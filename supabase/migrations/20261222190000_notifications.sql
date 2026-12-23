-- Notifications to chat apps and webhooks.
--
-- A channel belongs to a project (ticket and sprint events) or a docs space (doc
-- events) and posts to Slack, Microsoft Teams, Discord, Google Chat or any HTTPS
-- endpoint (signed). Its URL is a secret: the server encrypts it with a key derived
-- from WORKLOOP_SECRET and keeps it in a table only the service role can read.
--
-- Events are queued by triggers into notification_outbox (one row per channel and
-- event) in the same transaction as the change, so the app, the API, AI tokens and
-- GitHub all notify the same way. The server sends queued rows after each request
-- that changes something, retries failures with backoff and keeps a delivery log.

create table public.notification_channels (
  id uuid primary key default app.uuid7(),
  project_id uuid references public.projects (id) on delete cascade,
  space_id uuid references public.spaces (id) on delete cascade,
  kind text not null check (kind in ('slack', 'teams', 'discord', 'google_chat', 'webhook')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  url_hint text not null check (char_length(url_hint) <= 120),
  events text[] not null default '{}',
  enabled boolean not null default true,
  created_by uuid references public.profiles (user_id) on delete set null,
  last_status text check (last_status in ('ok', 'failing')),
  last_delivery_at timestamptz,
  consecutive_failures int not null default 0,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((project_id is null) <> (space_id is null)),
  check (events <@ array['ticket.created','ticket.status_changed','ticket.assigned','comment.created',
                         'sprint.started','sprint.completed','doc.created']::text[])
);
create index notification_channels_project_idx on public.notification_channels (project_id) where project_id is not null;
create index notification_channels_space_idx on public.notification_channels (space_id) where space_id is not null;
-- Delivery results update last_status and friends; those must not bump the version
-- an admin is editing against.
create or replace function app.touch_channel_version() returns trigger
language plpgsql as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  if (new.name, new.events, new.enabled, new.url_hint) is distinct from (old.name, old.events, old.enabled, old.url_hint) then
    new.version := old.version + 1;
    new.updated_at := now();
  else
    new.version := old.version;
  end if;
  return new;
end $$;
create trigger notification_channels_version before update on public.notification_channels for each row execute function app.touch_channel_version();
alter table public.notification_channels enable row level security;

-- Encrypted URL and webhook signing secret. No policies: only the service role reads it.
create table public.notification_channel_secrets (
  channel_id uuid primary key references public.notification_channels (id) on delete cascade,
  url_sealed text not null,
  signing_secret_sealed text
);
alter table public.notification_channel_secrets enable row level security;

create table public.notification_outbox (
  id uuid primary key default app.uuid7(),
  channel_id uuid not null references public.notification_channels (id) on delete cascade,
  event text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'dead')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  response_status int,
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notification_outbox_due_idx on public.notification_outbox (next_attempt_at) where status in ('pending', 'failed');
create index notification_outbox_channel_idx on public.notification_outbox (channel_id, created_at desc);
alter table public.notification_outbox enable row level security;

create or replace function app.can_manage_channel(p_project uuid, p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_project is not null then app.project_can(p_project, 'project.integrations')
              else app.is_space_admin(p_space) end
$$;

create policy nc_select on public.notification_channels for select to authenticated
  using (app.can_manage_channel(project_id, space_id));
create policy nc_insert on public.notification_channels for insert to authenticated
  with check (app.can_manage_channel(project_id, space_id) and created_by = app.uid());
create policy nc_update on public.notification_channels for update to authenticated
  using (app.can_manage_channel(project_id, space_id)) with check (app.can_manage_channel(project_id, space_id));
create policy nc_delete on public.notification_channels for delete to authenticated
  using (app.can_manage_channel(project_id, space_id));
create policy no_select on public.notification_outbox for select to authenticated
  using (exists (select 1 from public.notification_channels c where c.id = channel_id
                  and app.can_manage_channel(c.project_id, c.space_id)));
grant select, insert, update, delete on public.notification_channels to authenticated;
grant select on public.notification_outbox to authenticated;

-- ---------------------------------------------------------------- queueing events
create or replace function app.actor_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p.display_name from public.profiles p where p.user_id = app.uid()),
    case current_setting('app.actor_label', true) when 'bitbucket' then 'Bitbucket' when 'github' then 'GitHub' else null end,
    'Workloop')
$$;

create or replace function app.enqueue_notification(p_project uuid, p_space uuid, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notification_outbox (channel_id, event, payload)
  select c.id, p_event, p_payload || jsonb_build_object('event', p_event, 'actor', app.actor_name(), 'at', now())
  from public.notification_channels c
  where c.enabled and p_event = any (c.events)
    and ((p_project is not null and c.project_id = p_project) or (p_space is not null and c.space_id = p_space));
end $$;

create or replace function app.ticket_payload(w public.work_items) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'project', jsonb_build_object('key', p.key, 'name', p.name),
    'ticket', jsonb_build_object(
      'key', p.key || '-' || w.number, 'number', w.number, 'title', w.title, 'priority', w.priority,
      'status', (select s.name from public.statuses s where s.id = w.status_id),
      'assignee', (select pr.display_name from public.profiles pr where pr.user_id = w.assignee_id),
      'path', '/p/' || p.key || '/items/' || w.number))
  from public.projects p where p.id = w.project_id
$$;

create or replace function app.notify_work_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.notification_channels c where c.project_id = new.project_id and c.enabled) then
    return null;
  end if;
  if new.deleted_at is not null then return null; end if;
  if tg_op = 'INSERT' then
    perform app.enqueue_notification(new.project_id, null, 'ticket.created', app.ticket_payload(new));
    return null;
  end if;
  if new.status_id is distinct from old.status_id then
    perform app.enqueue_notification(new.project_id, null, 'ticket.status_changed',
      app.ticket_payload(new) || jsonb_build_object('from_status', (select s.name from public.statuses s where s.id = old.status_id)));
  end if;
  if new.assignee_id is distinct from old.assignee_id and new.assignee_id is not null then
    perform app.enqueue_notification(new.project_id, null, 'ticket.assigned', app.ticket_payload(new));
  end if;
  return null;
end $$;
create trigger work_items_channels after insert or update of status_id, assignee_id on public.work_items
  for each row execute function app.notify_work_item();

create or replace function app.notify_comment_channels() returns trigger
language plpgsql security definer set search_path = '' as $$
declare w public.work_items;
begin
  select * into w from public.work_items where id = new.work_item_id;
  if w.id is null or w.deleted_at is not null
     or not exists (select 1 from public.notification_channels c where c.project_id = w.project_id and c.enabled) then
    return null;
  end if;
  perform app.enqueue_notification(w.project_id, null, 'comment.created',
    app.ticket_payload(w) || jsonb_build_object('comment', left(coalesce(new.body_text, ''), 500)));
  return null;
end $$;
create trigger comments_channels after insert on public.comments for each row execute function app.notify_comment_channels();

create or replace function app.notify_sprint() returns trigger
language plpgsql security definer set search_path = '' as $$
declare payload jsonb;
begin
  if new.state = old.state or not exists (select 1 from public.notification_channels c where c.project_id = new.project_id and c.enabled) then
    return null;
  end if;
  select jsonb_build_object(
    'project', jsonb_build_object('key', p.key, 'name', p.name),
    'sprint', jsonb_build_object('name', new.name, 'goal', new.goal, 'ends', new.end_at,
      'tickets', (select count(*) from public.work_items w where w.sprint_id = new.id and w.deleted_at is null),
      'done', (select count(*) from public.work_items w join public.statuses s on s.id = w.status_id
                where w.sprint_id = new.id and w.deleted_at is null and s.category = 'done'),
      'path', '/p/' || p.key || '/sprints'))
  into payload from public.projects p where p.id = new.project_id;
  if new.state = 'active' and old.state = 'planned' then
    perform app.enqueue_notification(new.project_id, null, 'sprint.started', payload);
  elsif new.state = 'closed' and old.state = 'active' then
    perform app.enqueue_notification(new.project_id, null, 'sprint.completed', payload);
  end if;
  return null;
end $$;
create trigger sprints_channels after update of state on public.sprints for each row execute function app.notify_sprint();

create or replace function app.notify_doc() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.notification_channels c where c.space_id = new.space_id and c.enabled) then
    return null;
  end if;
  perform app.enqueue_notification(null, new.space_id, 'doc.created', jsonb_build_object(
    'space', jsonb_build_object('id', s.id, 'name', s.name),
    'doc', jsonb_build_object('title', coalesce(nullif(new.title, ''), 'Untitled'), 'path', '/docs/' || s.id || '/' || new.id)))
  from public.spaces s where s.id = new.space_id;
  return null;
end $$;
create trigger docs_channels after insert on public.docs for each row execute function app.notify_doc();

-- ---------------------------------------------------------------- sending (service role only)
-- Claim due rows; returns them with the channel's kind and sealed secrets.
create or replace function public.notification_claim(p_limit int default 20)
returns table (id uuid, channel_id uuid, kind text, event text, payload jsonb, attempts int,
               url_sealed text, signing_secret_sealed text)
language sql security definer set search_path = '' as $$
  with due as (
    select o.id from public.notification_outbox o
    where o.status in ('pending', 'failed') and o.next_attempt_at <= now()
    order by o.created_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  ), claimed as (
    update public.notification_outbox o
       set status = 'sending', attempts = o.attempts + 1, next_attempt_at = now() + interval '2 minutes'
      from due where o.id = due.id
    returning o.*
  )
  select c.id, c.channel_id, ch.kind, c.event, c.payload, c.attempts, s.url_sealed, s.signing_secret_sealed
  from claimed c
  join public.notification_channels ch on ch.id = c.channel_id
  left join public.notification_channel_secrets s on s.channel_id = c.channel_id
  order by c.created_at
$$;

-- Record the result. Failures retry after 1, 5, 30 minutes, 2 and 12 hours, then stop.
-- p_give_up stops at once (the webhook was deleted, or the address is refused).
create or replace function public.notification_result(p_id uuid, p_ok boolean, p_status int, p_error text, p_give_up boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare r public.notification_outbox;
begin
  update public.notification_outbox o
     set status = case when p_ok then 'sent' when p_give_up or o.attempts >= 6 then 'dead' else 'failed' end,
         response_status = p_status,
         last_error = case when p_ok then null else left(p_error, 500) end,
         sent_at = case when p_ok then now() else o.sent_at end,
         next_attempt_at = now() + case o.attempts when 1 then interval '1 minute' when 2 then interval '5 minutes'
                                   when 3 then interval '30 minutes' when 4 then interval '2 hours' else interval '12 hours' end
   where o.id = p_id
  returning * into r;
  if r.id is null then return; end if;
  update public.notification_channels c
     set last_status = case when p_ok then 'ok' else 'failing' end,
         last_delivery_at = now(),
         consecutive_failures = case when p_ok then 0 else c.consecutive_failures + 1 end
   where c.id = r.channel_id;
end $$;

-- Keep the log small: sent rows older than 30 days and dead rows older than 90 go.
create or replace function public.notification_cleanup() returns void
language sql security definer set search_path = '' as $$
  delete from public.notification_outbox
   where (status = 'sent' and created_at < now() - interval '30 days')
      or (status = 'dead' and created_at < now() - interval '90 days')
$$;

revoke execute on function public.notification_claim(int) from public, anon, authenticated;
revoke execute on function public.notification_result(uuid, boolean, int, text, boolean) from public, anon, authenticated;
revoke execute on function public.notification_cleanup() from public, anon, authenticated;
grant execute on function public.notification_claim(int) to service_role;
grant execute on function public.notification_result(uuid, boolean, int, text, boolean) to service_role;
grant execute on function public.notification_cleanup() to service_role;
grant select, insert, update, delete on public.notification_channel_secrets to service_role;
grant select, insert, update on public.notification_outbox to service_role;

insert into public.schema_migrations (version) values ('20261222190000') on conflict do nothing;
