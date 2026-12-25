-- Notification emails (WL-5, part 2).
--
-- In-app notifications are grouped into at most one email per person every few
-- minutes and sent through the workspace's email connection (20261225130000).
-- Notices read in the app before the email goes out are left out; if nothing is
-- left, no email is sent. Each person chooses which kinds come by email and can
-- turn email off (also from the unsubscribe link in every email).
--
-- email_digests is the queue: one row per email, with retries after 1, 5 and 30
-- minutes and 2 hours, then "dead". While the connection is off or failing,
-- nothing is built or sent; queued emails wait until an admin fixes it.
--
-- Chat apps and webhooks get the same retry schedule: the 12-hour retry is gone.

-- ---------------------------------------------------------------- which notices were emailed
alter table public.notifications add column if not exists emailed_at timestamptz;
-- Nothing from before this migration is ever emailed.
update public.notifications set emailed_at = created_at where emailed_at is null;
create index if not exists notifications_email_pending on public.notifications (user_id, created_at) where emailed_at is null;

-- ---------------------------------------------------------------- preferences
-- notification_prefs gains {"email": bool, "email_kinds": {"assigned": bool, ...}}.
-- Missing keys mean "on", like the in-app kinds.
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
  foreach field in array array['sounds', 'email'] loop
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

-- The unsubscribe link (no sign-in; the server checks the link's signature first).
create or replace function public.email_unsubscribe(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  update public.profiles
     set notification_prefs = coalesce(notification_prefs, '{}'::jsonb) || '{"email": false}'::jsonb
   where user_id = p_user
$$;

-- ---------------------------------------------------------------- the queue
create table public.email_digests (
  id uuid primary key default app.uuid7(),
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  notification_ids uuid[] not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'skipped', 'failed', 'dead')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_digests_due_idx on public.email_digests (next_attempt_at) where status in ('pending', 'failed');
create index email_digests_user_idx on public.email_digests (user_id, created_at desc);
-- No policies: only the server reads it.
alter table public.email_digests enable row level security;

-- Group waiting notices into emails. A person gets one when their oldest waiting
-- notice is p_window old and they had no email in the last p_window, so a burst of
-- changes becomes one email and there's time to read things in the app first.
create or replace function public.email_digest_build(p_window interval default interval '5 minutes', p_limit int default 50)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  conn public.email_connection;
  cutoff timestamptz;
  made int := 0;
begin
  -- One builder at a time; a second caller just returns.
  if not pg_try_advisory_xact_lock(hashtext('workloop:email_digest_build')) then return 0; end if;
  select * into conn from public.email_connection where id;
  if conn.id is null or not conn.enabled or conn.status <> 'ok' then return 0; end if;
  -- Never email notices from before the connection, or older than a day (a long pause).
  cutoff := greatest(conn.created_at, now() - interval '1 day');

  -- Settled without an email: too old, already read, removed people, or not wanted by email.
  update public.notifications n
     set emailed_at = now()
    from public.profiles pr
   where pr.user_id = n.user_id
     and n.emailed_at is null
     and (n.created_at <= cutoff
          or n.read_at is not null
          or pr.deactivated_at is not null
          or pr.notification_prefs->>'email' = 'false'
          or coalesce(pr.notification_prefs->'email_kinds'->>n.kind, 'true') = 'false');

  with ready as (
    select n.user_id
      from public.notifications n
     where n.emailed_at is null
       and not exists (select 1 from public.email_digests d where d.user_id = n.user_id and d.created_at > now() - p_window)
     group by n.user_id
    having min(n.created_at) <= now() - p_window
     limit least(greatest(p_limit, 1), 200)
  ), ins as (
    insert into public.email_digests (user_id, notification_ids)
    select r.user_id,
           array(select n.id from public.notifications n
                  where n.user_id = r.user_id and n.emailed_at is null
                  order by n.created_at limit 50)
      from ready r
    returning notification_ids
  )
  update public.notifications n set emailed_at = now()
    from ins where n.id = any (ins.notification_ids);
  get diagnostics made = row_count;
  return made;
end $$;

-- Claim due emails with what to put in them. Notices read since the email was
-- queued are left out (the sender skips an email with nothing left).
create or replace function public.email_digest_claim(p_limit int default 20)
returns table (id uuid, user_id uuid, email text, display_name text, prefs jsonb, attempts int, items jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.email_connection c where c.id and c.enabled and c.status = 'ok') then return; end if;
  return query
  with due as (
    select d.id from public.email_digests d
     where d.status in ('pending', 'failed') and d.next_attempt_at <= now()
     order by d.created_at
     limit least(greatest(p_limit, 1), 100)
       for update skip locked
  ), claimed as (
    update public.email_digests d
       set status = 'sending', attempts = d.attempts + 1, next_attempt_at = now() + interval '5 minutes'
      from due where d.id = due.id
    returning d.*
  )
  select c.id, c.user_id, pr.email, pr.display_name, coalesce(pr.notification_prefs, '{}'::jsonb), c.attempts,
    (select coalesce(jsonb_agg(jsonb_build_object(
              'id', n.id, 'kind', n.kind, 'title', n.title, 'entity_type', n.entity_type, 'entity_id', n.entity_id,
              'created_at', n.created_at, 'actor_name', a.display_name, 'project_key', p.key,
              'item_number', wi.number, 'doc_space_id', dc.space_id) order by n.created_at), '[]'::jsonb)
       from public.notifications n
       left join public.profiles a on a.user_id = n.actor_id
       left join public.work_items wi on n.entity_type = 'work_item' and wi.id = n.entity_id
       left join public.projects p on p.id = wi.project_id
       left join public.docs dc on n.entity_type = 'doc' and dc.id = n.entity_id
      where n.id = any (c.notification_ids) and n.read_at is null)
  from claimed c
  join public.profiles pr on pr.user_id = c.user_id;
end $$;

-- Record a result. Failures retry after 1, 5, 30 minutes and 2 hours, then "dead".
-- p_requeue puts it back without counting the try (the connection stopped working:
-- sending pauses until an admin fixes it). p_skipped: nothing left to send.
create or replace function public.email_digest_result(p_id uuid, p_ok boolean, p_error text,
  p_give_up boolean default false, p_skipped boolean default false, p_requeue boolean default false)
returns void
language sql security definer set search_path = '' as $$
  update public.email_digests d
     set status = case when p_requeue then 'pending' when p_skipped then 'skipped' when p_ok then 'sent'
                       when p_give_up or d.attempts >= 5 then 'dead' else 'failed' end,
         attempts = case when p_requeue then greatest(d.attempts - 1, 0) else d.attempts end,
         last_error = case when p_ok or p_skipped then null else left(p_error, 500) end,
         sent_at = case when p_ok then now() else d.sent_at end,
         next_attempt_at = case when p_requeue then now()
                                else now() + case d.attempts when 1 then interval '1 minute' when 2 then interval '5 minutes'
                                                             when 3 then interval '30 minutes' else interval '2 hours' end end
   where d.id = p_id
$$;

-- ---------------------------------------------------------------- same retries everywhere
create or replace function public.notification_result(p_id uuid, p_ok boolean, p_status int, p_error text, p_give_up boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare r public.notification_outbox;
begin
  update public.notification_outbox o
     set status = case when p_ok then 'sent' when p_give_up or o.attempts >= 5 then 'dead' else 'failed' end,
         response_status = p_status,
         last_error = case when p_ok then null else left(p_error, 500) end,
         sent_at = case when p_ok then now() else o.sent_at end,
         next_attempt_at = now() + case o.attempts when 1 then interval '1 minute' when 2 then interval '5 minutes'
                                   when 3 then interval '30 minutes' else interval '2 hours' end
   where o.id = p_id
  returning * into r;
  if r.id is null then return; end if;
  update public.notification_channels c
     set last_status = case when p_ok then 'ok' else 'failing' end,
         last_delivery_at = now(),
         consecutive_failures = case when p_ok then 0 else c.consecutive_failures + 1 end
   where c.id = r.channel_id;
end $$;

create or replace function public.app_outbox_result(p_id uuid, p_ok boolean, p_error text, p_give_up boolean default false)
returns void
language sql security definer set search_path = '' as $$
  update public.app_outbox o
     set status = case when p_ok then 'sent' when p_give_up or o.attempts >= 5 then 'dead' else 'failed' end,
         last_error = case when p_ok then null else left(p_error, 500) end,
         sent_at = case when p_ok then now() else o.sent_at end,
         next_attempt_at = now() + case o.attempts when 1 then interval '1 minute' when 2 then interval '5 minutes'
                                   when 3 then interval '30 minutes' else interval '2 hours' end
   where o.id = p_id
$$;

-- Keep the queues small (called by the daily cron).
create or replace function public.notification_cleanup() returns void
language sql security definer set search_path = '' as $$
  delete from public.notification_outbox
   where (status = 'sent' and created_at < now() - interval '30 days')
      or (status = 'dead' and created_at < now() - interval '90 days');
  delete from public.app_outbox
   where (status = 'sent' and created_at < now() - interval '30 days')
      or (status = 'dead' and created_at < now() - interval '90 days');
  delete from public.email_digests
   where (status in ('sent', 'skipped') and created_at < now() - interval '30 days')
      or (status = 'dead' and created_at < now() - interval '90 days');
$$;

-- ---------------------------------------------------------------- grants
revoke execute on function public.email_unsubscribe(uuid) from public, anon, authenticated;
revoke execute on function public.email_digest_build(interval, int) from public, anon, authenticated;
revoke execute on function public.email_digest_claim(int) from public, anon, authenticated;
revoke execute on function public.email_digest_result(uuid, boolean, text, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.email_unsubscribe(uuid) to service_role;
grant execute on function public.email_digest_build(interval, int) to service_role;
grant execute on function public.email_digest_claim(int) to service_role;
grant execute on function public.email_digest_result(uuid, boolean, text, boolean, boolean, boolean) to service_role;
grant select, insert, update, delete on public.email_digests to service_role;

insert into public.schema_migrations (version) values ('20261225140000') on conflict do nothing;
