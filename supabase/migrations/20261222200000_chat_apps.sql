-- Two-way chat apps: a Slack app, a Microsoft Teams bot and Intercom, each brought by
-- the workspace (its own app id and secrets). Workspace admins with "settings.manage"
-- set them up through the server, which encrypts the secrets; nothing here is readable
-- from the browser except through the API.

create table public.chat_apps (
  provider text primary key check (provider in ('slack', 'teams', 'intercom')),
  enabled boolean not null default false,
  -- Non-secret settings: default project key, Slack team id, Teams app id and tenant id,
  -- Intercom admin id and region. Secrets live in chat_app_secrets.
  config jsonb not null default '{}'::jsonb,
  last_event_at timestamptz,
  updated_by uuid references public.profiles (user_id) on delete set null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.chat_apps enable row level security;

create or replace function app.touch_chat_app_version() returns trigger
language plpgsql as $$
begin
  new.created_at := old.created_at;
  new.provider := old.provider;
  if (new.enabled, new.config) is distinct from (old.enabled, old.config) then
    new.version := old.version + 1;
    new.updated_at := now();
  else
    new.version := old.version;
  end if;
  return new;
end $$;
create trigger chat_apps_version before update on public.chat_apps for each row execute function app.touch_chat_app_version();

-- Sealed JSON of the provider's secrets (signing secret, bot token, app password, access token).
create table public.chat_app_secrets (
  provider text primary key references public.chat_apps (provider) on delete cascade,
  sealed text not null
);
alter table public.chat_app_secrets enable row level security;

-- Intercom conversations linked to tickets.
create table public.intercom_links (
  id uuid primary key default app.uuid7(),
  work_item_id uuid not null references public.work_items (id) on delete cascade,
  conversation_id text not null check (char_length(conversation_id) between 1 and 64),
  title text check (char_length(title) <= 300),
  created_by uuid references public.profiles (user_id) on delete set null,
  created_at timestamptz not null default now(),
  unique (work_item_id, conversation_id)
);
create index intercom_links_conversation_idx on public.intercom_links (conversation_id);
alter table public.intercom_links enable row level security;
create policy il_select on public.intercom_links for select to authenticated
  using (app.can_view_project(app.item_project(work_item_id)));
create policy il_delete on public.intercom_links for delete to authenticated
  using (app.can_edit_project(app.item_project(work_item_id)));
grant select, delete on public.intercom_links to authenticated;

-- Work for the chat apps that must reach them after a change (today: Intercom notes when a
-- linked ticket's status changes). Sent by the same runs as notification_outbox.
create table public.app_outbox (
  id uuid primary key default app.uuid7(),
  provider text not null check (provider in ('slack', 'teams', 'intercom')),
  kind text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'dead')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text check (char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index app_outbox_due_idx on public.app_outbox (next_attempt_at) where status in ('pending', 'failed');
alter table public.app_outbox enable row level security;

create or replace function app.notify_intercom_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status_id is not distinct from old.status_id or new.deleted_at is not null then return null; end if;
  if not exists (select 1 from public.intercom_links l where l.work_item_id = new.id) then return null; end if;
  if not exists (select 1 from public.chat_apps a where a.provider = 'intercom' and a.enabled) then return null; end if;
  insert into public.app_outbox (provider, kind, payload)
  select 'intercom', 'note', jsonb_build_object(
    'conversation_id', l.conversation_id,
    'event', 'ticket.status_changed',
    'actor', app.actor_name(),
    'ticket', app.ticket_payload(new) -> 'ticket',
    'from_status', (select s.name from public.statuses s where s.id = old.status_id))
  from public.intercom_links l where l.work_item_id = new.id;
  return null;
end $$;
create trigger work_items_intercom after update of status_id on public.work_items
  for each row execute function app.notify_intercom_status();

create or replace function public.app_outbox_claim(p_limit int default 20)
returns setof public.app_outbox
language sql security definer set search_path = '' as $$
  with due as (
    select o.id from public.app_outbox o
    where o.status in ('pending', 'failed') and o.next_attempt_at <= now()
    order by o.created_at limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  update public.app_outbox o
     set status = 'sending', attempts = o.attempts + 1, next_attempt_at = now() + interval '2 minutes'
    from due where o.id = due.id
  returning o.*
$$;

create or replace function public.app_outbox_result(p_id uuid, p_ok boolean, p_error text, p_give_up boolean default false)
returns void
language sql security definer set search_path = '' as $$
  update public.app_outbox o
     set status = case when p_ok then 'sent' when p_give_up or o.attempts >= 6 then 'dead' else 'failed' end,
         last_error = case when p_ok then null else left(p_error, 500) end,
         sent_at = case when p_ok then now() else o.sent_at end,
         next_attempt_at = now() + case o.attempts when 1 then interval '1 minute' when 2 then interval '5 minutes'
                                   when 3 then interval '30 minutes' when 4 then interval '2 hours' else interval '12 hours' end
   where o.id = p_id
$$;

-- Keep the queue small (called by the daily cron with notification_cleanup).
create or replace function public.notification_cleanup() returns void
language sql security definer set search_path = '' as $$
  delete from public.notification_outbox
   where (status = 'sent' and created_at < now() - interval '30 days')
      or (status = 'dead' and created_at < now() - interval '90 days');
  delete from public.app_outbox
   where (status = 'sent' and created_at < now() - interval '30 days')
      or (status = 'dead' and created_at < now() - interval '90 days');
$$;

revoke execute on function public.app_outbox_claim(int) from public, anon, authenticated;
revoke execute on function public.app_outbox_result(uuid, boolean, text, boolean) from public, anon, authenticated;
grant execute on function public.app_outbox_claim(int) to service_role;
grant execute on function public.app_outbox_result(uuid, boolean, text, boolean) to service_role;
grant select, insert, update, delete on public.chat_apps, public.chat_app_secrets, public.app_outbox to service_role;
grant select, insert, update, delete on public.intercom_links to service_role;

insert into public.schema_migrations (version) values ('20261222200000') on conflict do nothing;
