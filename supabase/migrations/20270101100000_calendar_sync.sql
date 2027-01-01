-- WL-57, WL-58: calendar sync and Zoom meetings.
--
-- Workloop now reads every member's main calendar (Google or Microsoft), keeps real meetings and
-- out-of-office blocks from the start of last month's last week to about a month ahead, and shows
-- who is in which meeting. A meeting in several members' calendars is stored once. People in a
-- meeting see its title, details and join link; everyone else sees only "Meeting" and the time.
--
-- Access comes from an admin allowing it for the whole company (Microsoft 365 admin approval,
-- Google Workspace service account), or from each person connecting their own account.
-- Zoom joins Google Meet and Teams as a place to make meetings.

-- Zoom, and company-wide access per provider.
alter table public.calendar_apps drop constraint if exists calendar_apps_provider_check;
alter table public.calendar_apps add constraint calendar_apps_provider_check check (provider in ('google', 'microsoft', 'zoom'));
alter table public.calendar_apps
  add column if not exists org_enabled boolean not null default false,
  -- Google: the service account key. Microsoft: nothing secret (approval lives at Microsoft). Encrypted.
  add column if not exists sealed_org text,
  -- Google Workspace: the company's email domains, comma separated.
  add column if not exists org_domains text check (char_length(org_domains) <= 500);

alter table public.calendar_connections drop constraint if exists calendar_connections_provider_check;
alter table public.calendar_connections add constraint calendar_connections_provider_check check (provider in ('google', 'microsoft', 'zoom'));
-- The account allowed Workloop to read its calendar (older Google connections only allowed making events).
alter table public.calendar_connections add column if not exists can_read boolean not null default false;
update public.calendar_connections set can_read = true where provider = 'microsoft';

alter table public.meetings drop constraint if exists meetings_provider_check;
alter table public.meetings add constraint meetings_provider_check check (provider in ('google', 'microsoft', 'zoom'));
alter table public.meetings
  -- A Zoom meeting's invitation: the Google or Outlook event that carries its link.
  add column if not exists calendar_provider text check (calendar_provider in ('google', 'microsoft')),
  add column if not exists calendar_event_id text check (char_length(calendar_event_id) <= 1024),
  -- The event's id in every calendar, so the synced copy isn't shown twice and its changes reach the meeting.
  add column if not exists ical_uid text check (char_length(ical_uid) <= 1024);
create index if not exists meetings_ical_uid on public.meetings (ical_uid) where ical_uid is not null;

-- One row per meeting or out-of-office block, stored once across everyone's calendars.
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  ical_uid text not null check (char_length(ical_uid) <= 1024),
  kind text not null check (kind in ('meeting', 'out_of_office')),
  title text check (char_length(title) <= 200),
  description text check (char_length(description) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  join_url text check (join_url like 'https://%' and char_length(join_url) <= 2000),
  video text check (video in ('meet', 'teams', 'zoom', 'webex')),
  organizer_id uuid references public.profiles(user_id) on delete set null,
  -- People invited who aren't in the workspace. Only the number: their emails aren't kept.
  external_guests int not null default 0 check (external_guests >= 0),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- A repeating meeting shares one iCalUID, so each occurrence is its own row.
  unique (ical_uid, starts_at)
);
create index if not exists calendar_events_time on public.calendar_events (starts_at);

-- Which members' calendars hold the event: it goes away when none does.
create table if not exists public.calendar_event_sources (
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  external_id text not null check (char_length(external_id) <= 1024),
  primary key (event_id, user_id, provider)
);
create index if not exists calendar_event_sources_user on public.calendar_event_sources (user_id, provider);

-- Members in the event (declined ones are left out).
create table if not exists public.calendar_event_attendees (
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  primary key (event_id, user_id)
);
create index if not exists calendar_event_attendees_user on public.calendar_event_attendees (user_id);

-- Per member and provider: how their calendar is read, the push subscription, and the last sync.
create table if not exists public.calendar_sync (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  source text not null check (source in ('org', 'personal')),
  -- Google channel id or Microsoft subscription id; the secret it carries is kept only as a hash.
  channel_id text check (char_length(channel_id) <= 200),
  channel_hash text,
  resource_id text check (char_length(resource_id) <= 500),
  channel_expires_at timestamptz,
  synced_at timestamptz,
  error text check (char_length(error) <= 300),
  primary key (user_id, provider)
);
create unique index if not exists calendar_sync_channel on public.calendar_sync (channel_id) where channel_id is not null;

alter table public.calendar_events enable row level security;
alter table public.calendar_event_sources enable row level security;
alter table public.calendar_event_attendees enable row level security;
alter table public.calendar_sync enable row level security;
revoke all on public.calendar_events, public.calendar_event_sources, public.calendar_event_attendees, public.calendar_sync from anon, authenticated;
grant select, insert, update, delete on public.calendar_events, public.calendar_event_sources, public.calendar_event_attendees, public.calendar_sync to service_role;

-- Meetings made in Workloop follow the same rule as synced ones: the title only for people in it.
create or replace function app.meeting_json(m public.meetings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'title', case when p.mine then m.title end, 'starts_at', m.starts_at, 'ends_at', m.ends_at, 'provider', m.provider,
    'organizer_id', m.organizer_id, 'cancelled_at', m.cancelled_at, 'attendee_ids', to_jsonb(p.ids), 'in_it', p.mine,
    'join_url', case when p.mine then m.join_url end, 'description', case when p.mine then m.description end)
  from (
    select coalesce(array_agg(a.user_id order by a.user_id), '{}'::uuid[]) as ids,
           m.organizer_id = app.uid() or coalesce(bool_or(a.user_id = app.uid()), false) as mine
    from public.meeting_attendees a where a.meeting_id = m.id
  ) p
$$;

-- What a member sees of a synced event: details only when they're in it. Out-of-office blocks
-- have only their owner in them, so only the owner sees the title.
create or replace function app.calendar_event_json(c public.calendar_events) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'source', 'calendar', 'kind', c.kind, 'starts_at', c.starts_at, 'ends_at', c.ends_at, 'all_day', c.all_day,
    'organizer_id', c.organizer_id, 'attendee_ids', to_jsonb(p.ids), 'external_guests', c.external_guests, 'in_it', p.mine,
    'title', case when p.mine then c.title end, 'description', case when p.mine then c.description end,
    'join_url', case when p.mine and c.kind = 'meeting' then c.join_url end, 'video', case when p.mine then c.video end,
    'provider', null, 'cancelled_at', null)
  from (
    select coalesce(array_agg(a.user_id order by a.user_id), '{}'::uuid[]) as ids,
           coalesce(bool_or(a.user_id = app.uid()), false) or (c.kind = 'meeting' and c.organizer_id is not distinct from app.uid()) as mine
    from public.calendar_event_attendees a where a.event_id = c.id
  ) p
$$;

-- The Calendar page: meetings made in Workloop and synced events that overlap a range, for
-- members (not guests). A synced copy of a Workloop meeting is left out.
create or replace function public.calendar_list(p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.s, x.id), '[]'::jsonb)
  from (
    select app.meeting_json(m) || jsonb_build_object('source', 'workloop', 'kind', 'meeting', 'all_day', false, 'external_guests', 0,
             'video', case m.provider when 'google' then 'meet' when 'microsoft' then 'teams' else 'zoom' end) as j,
           m.starts_at as s, m.id
    from public.meetings m
    where app.is_member() and m.cancelled_at is null and m.starts_at < p_to and m.ends_at > p_from
    union all
    select app.calendar_event_json(c), c.starts_at, c.id
    from public.calendar_events c
    where app.is_member() and c.starts_at < p_to and c.ends_at > p_from
      and not exists (select 1 from public.meetings m where m.ical_uid = c.ical_uid and m.cancelled_at is null)
  ) x
$$;

create or replace function public.calendar_get(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.calendar_event_json(c) from public.calendar_events c where c.id = p_id and app.is_member()
$$;

-- The server saves one member's calendar for a time range after reading it. Events are matched
-- across calendars by iCalUID and start; the organizer and attendees are matched to members by
-- email. Someone whose own calendar is synced is in an event only when their own calendar holds
-- it (so declining or deleting it there counts); others are in it when someone's invitation
-- lists them. Whatever this
-- calendar no longer holds in the range (deleted, declined, no longer a meeting) is let go, and an
-- event no calendar holds any more is removed. Changes to meetings made in Workloop by this
-- member (moved, renamed, cancelled in Google or Outlook) are carried over to them.
create or replace function public.calendar_apply(p_user uuid, p_provider text, p_from timestamptz, p_to timestamptz, p_events jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  e jsonb;
  eid uuid;
  kept uuid[] := '{}';
  uids text[] := '{}';
  emails text[];
  members uuid[];
  m public.meetings;
begin
  for e in select value from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) loop
    select coalesce(array_agg(distinct x), '{}') into emails from (
      select lower(a->>'email') as x
      from jsonb_array_elements(coalesce(e->'attendees', '[]'::jsonb)) a
      where a->>'email' is not null and not coalesce((a->>'declined')::boolean, false)
      union select lower(e->>'organizer_email') where e->>'organizer_email' is not null
    ) q;

    insert into public.calendar_events as c (ical_uid, kind, title, description, starts_at, ends_at, all_day, join_url, video, organizer_id, external_guests)
    values (
      e->>'ical_uid', e->>'kind', left(nullif(btrim(e->>'title'), ''), 200), left(nullif(btrim(e->>'description'), ''), 2000),
      (e->>'starts_at')::timestamptz, (e->>'ends_at')::timestamptz, coalesce((e->>'all_day')::boolean, false),
      nullif(e->>'join_url', ''), nullif(e->>'video', ''),
      (select p.user_id from public.profiles p where lower(p.email) = lower(e->>'organizer_email') and p.deactivated_at is null limit 1),
      (select count(*) from unnest(emails) x where not exists (select 1 from public.profiles p where lower(p.email) = x and p.deactivated_at is null))
    )
    on conflict (ical_uid, starts_at) do update set
      kind = excluded.kind, title = excluded.title, description = excluded.description, ends_at = excluded.ends_at,
      all_day = excluded.all_day, join_url = excluded.join_url, video = excluded.video, organizer_id = excluded.organizer_id,
      external_guests = excluded.external_guests, updated_at = now()
    returning c.id into eid;

    insert into public.calendar_event_sources (event_id, user_id, provider, external_id)
    values (eid, p_user, p_provider, left(e->>'external_id', 1024))
    on conflict (event_id, user_id, provider) do update set external_id = excluded.external_id;

    if e->>'kind' = 'out_of_office' then
      members := array[p_user];
    else
      select coalesce(array_agg(distinct u), '{}') into members from (
        select p.user_id as u from public.profiles p
        where lower(p.email) = any(emails) and p.deactivated_at is null and p.workspace_role <> 'guest'
          and not exists (select 1 from public.calendar_sync s where s.user_id = p.user_id and s.synced_at is not null and s.error is null)
        union select s.user_id from public.calendar_event_sources s where s.event_id = eid
      ) q;
    end if;

    delete from public.calendar_event_attendees where event_id = eid and user_id <> all(members);
    insert into public.calendar_event_attendees (event_id, user_id) select eid, x from unnest(members) x on conflict do nothing;
    kept := kept || eid;
    uids := uids || (e->>'ical_uid');
  end loop;

  with gone as (
    delete from public.calendar_event_sources s using public.calendar_events c
    where s.event_id = c.id and s.user_id = p_user and s.provider = p_provider
      and c.starts_at < p_to and c.ends_at > p_from and c.id <> all(kept)
    returning s.event_id
  )
  delete from public.calendar_event_attendees a using gone where a.event_id = gone.event_id and a.user_id = p_user;
  delete from public.calendar_events c where not exists (select 1 from public.calendar_event_sources s where s.event_id = c.id);

  -- Meetings made in Workloop: moved or renamed in the organizer's calendar.
  update public.meetings mt set starts_at = (x->>'starts_at')::timestamptz, ends_at = (x->>'ends_at')::timestamptz,
    title = coalesce(left(nullif(btrim(x->>'title'), ''), 200), mt.title)
  from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) x
  where mt.ical_uid = x->>'ical_uid' and mt.organizer_id = p_user and mt.cancelled_at is null
    and coalesce(mt.calendar_provider, mt.provider) = p_provider
    and (x->>'ends_at')::timestamptz > (x->>'starts_at')::timestamptz
    and (x->>'ends_at')::timestamptz <= (x->>'starts_at')::timestamptz + interval '24 hours'
    and (mt.starts_at, mt.ends_at, mt.title) is distinct from
        ((x->>'starts_at')::timestamptz, (x->>'ends_at')::timestamptz, coalesce(left(nullif(btrim(x->>'title'), ''), 200), mt.title));

  -- ...or deleted there: cancel it here too, and tell the people invited.
  for m in
    select * from public.meetings mt
    where mt.organizer_id = p_user and mt.cancelled_at is null and mt.ical_uid is not null
      and coalesce(mt.calendar_provider, mt.provider) = p_provider
      and mt.starts_at > now() and mt.starts_at < p_to and mt.ends_at > p_from
      and mt.ical_uid <> all(uids)
  loop
    update public.meetings set cancelled_at = now() where id = m.id;
    perform app.notify_meeting(m, 'cancelled');
  end loop;

  return cardinality(kept);
end $$;

-- Events that ended before the synced range are let go.
create or replace function public.calendar_trim(p_before timestamptz) returns int
language sql security definer set search_path = '' as $$
  with d as (delete from public.calendar_events where ends_at < p_before returning 1) select count(*)::int from d
$$;

-- Meetings made in Workloop now also keep the invitation's calendar event (Zoom) and its iCalUID.
create or replace function public.meeting_create(p_organizer uuid, p jsonb, p_attendees uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meetings;
begin
  insert into public.meetings (id, title, description, starts_at, ends_at, provider, external_id, join_url, organizer_id, calendar_provider, calendar_event_id, ical_uid)
  values ((p->>'id')::uuid, p->>'title', nullif(p->>'description', ''), (p->>'starts_at')::timestamptz, (p->>'ends_at')::timestamptz,
          p->>'provider', p->>'external_id', p->>'join_url', p_organizer,
          nullif(p->>'calendar_provider', ''), nullif(p->>'calendar_event_id', ''), nullif(p->>'ical_uid', ''))
  returning * into m;
  insert into public.meeting_attendees (meeting_id, user_id)
  select distinct m.id, x from unnest(p_attendees) x where x <> p_organizer;
  perform app.notify_meeting(m, 'invited');
end $$;

revoke all on function app.calendar_event_json(public.calendar_events) from public, anon, authenticated;
revoke all on function public.calendar_list(timestamptz, timestamptz), public.calendar_get(uuid) from public, anon;
grant execute on function public.calendar_list(timestamptz, timestamptz), public.calendar_get(uuid) to authenticated;
revoke all on function public.calendar_apply(uuid, text, timestamptz, timestamptz, jsonb), public.calendar_trim(timestamptz) from public, anon, authenticated;
grant execute on function public.calendar_apply(uuid, text, timestamptz, timestamptz, jsonb), public.calendar_trim(timestamptz) to service_role;
revoke all on function public.meeting_create(uuid, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.meeting_create(uuid, jsonb, uuid[]) to service_role;

insert into public.schema_migrations (version) values ('20270101100000') on conflict do nothing;
