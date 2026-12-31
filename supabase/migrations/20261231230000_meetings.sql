-- WL-57, WL-58: meetings. People connect their own Google or Microsoft account, schedule a
-- Google Meet or Microsoft Teams meeting from Workloop, and the calendar shows who is in which
-- meeting. Workloop only knows meetings made here; it never reads anyone's own calendar.
--
-- None of these tables can be read directly: the app reads meetings through meeting_list and
-- meeting_get, which give the join link only to the people in the meeting.

-- The workspace's own OAuth app per provider (Settings > Meetings). Server only.
create table if not exists public.calendar_apps (
  provider text primary key check (provider in ('google', 'microsoft')),
  enabled boolean not null default false,
  client_id text check (char_length(client_id) <= 300),
  tenant_id text check (char_length(tenant_id) <= 100),
  sealed_secret text,
  version int not null default 1,
  updated_by uuid references public.profiles(user_id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Each person's connected account; the tokens are encrypted. Server only.
create table if not exists public.calendar_connections (
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  email text not null,
  sealed text not null,
  -- expired: the provider refused the saved sign-in, so the person has to connect again.
  status text not null default 'ok' check (status in ('ok', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

create table if not exists public.meetings (
  id uuid primary key,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text check (char_length(description) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  provider text not null check (provider in ('google', 'microsoft')),
  external_id text not null,
  join_url text not null check (join_url like 'https://%'),
  organizer_id uuid not null references public.profiles(user_id) on delete cascade,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);
create index if not exists meetings_time on public.meetings (starts_at) where cancelled_at is null;

create table if not exists public.meeting_attendees (
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  primary key (meeting_id, user_id)
);
create index if not exists meeting_attendees_user on public.meeting_attendees (user_id);

alter table public.calendar_apps enable row level security;
alter table public.calendar_connections enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_attendees enable row level security;
revoke all on public.calendar_apps, public.calendar_connections, public.meetings, public.meeting_attendees from anon, authenticated;

-- What a workspace member sees of a meeting; the link and description only when they're in it.
create or replace function app.meeting_json(m public.meetings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'title', m.title, 'starts_at', m.starts_at, 'ends_at', m.ends_at, 'provider', m.provider,
    'organizer_id', m.organizer_id, 'cancelled_at', m.cancelled_at, 'attendee_ids', to_jsonb(p.ids), 'in_it', p.mine,
    'join_url', case when p.mine then m.join_url end, 'description', case when p.mine then m.description end)
  from (
    select coalesce(array_agg(a.user_id order by a.user_id), '{}'::uuid[]) as ids,
           m.organizer_id = app.uid() or coalesce(bool_or(a.user_id = app.uid()), false) as mine
    from public.meeting_attendees a where a.meeting_id = m.id
  ) p
$$;

-- Meetings that overlap a time range, for workspace members (not guests).
create or replace function public.meeting_list(p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(app.meeting_json(m) order by m.starts_at, m.id), '[]'::jsonb)
  from public.meetings m
  where app.is_member() and m.cancelled_at is null
    and m.starts_at < p_to and m.starts_at > p_from - interval '24 hours' and m.ends_at > p_from
$$;

-- One meeting, cancelled ones too (a notification can point at it).
create or replace function public.meeting_get(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.meeting_json(m) from public.meetings m where m.id = p_id and app.is_member()
$$;

create or replace function app.notify_meeting(m public.meetings, p_change text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id, changes)
  select a.user_id, 'meeting', 'meeting', m.id,
         m.title || ' · ' || to_char(m.starts_at at time zone coalesce(nullif(pr.time_zone, ''), 'UTC'), 'Dy DD Mon, HH24:MI'),
         m.organizer_id, array[p_change]
  from public.meeting_attendees a
  join public.profiles pr on pr.user_id = a.user_id and pr.deactivated_at is null
  where a.meeting_id = m.id and a.user_id <> m.organizer_id
$$;

-- The server saves a meeting after the provider made it, and tells everyone invited.
create or replace function public.meeting_create(p_organizer uuid, p jsonb, p_attendees uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.meetings;
begin
  insert into public.meetings (id, title, description, starts_at, ends_at, provider, external_id, join_url, organizer_id)
  values ((p->>'id')::uuid, p->>'title', nullif(p->>'description', ''), (p->>'starts_at')::timestamptz, (p->>'ends_at')::timestamptz,
          p->>'provider', p->>'external_id', p->>'join_url', p_organizer)
  returning * into m;
  insert into public.meeting_attendees (meeting_id, user_id)
  select distinct m.id, x from unnest(p_attendees) x where x <> p_organizer;
  perform app.notify_meeting(m, 'invited');
end $$;

create or replace function public.meeting_cancel(p_organizer uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m public.meetings;
begin
  update public.meetings set cancelled_at = now()
  where id = p_id and organizer_id = p_organizer and cancelled_at is null returning * into m;
  if m.id is null then return false; end if;
  perform app.notify_meeting(m, 'cancelled');
  return true;
end $$;

revoke all on function app.meeting_json(public.meetings), app.notify_meeting(public.meetings, text) from public, anon, authenticated;
revoke all on function public.meeting_list(timestamptz, timestamptz), public.meeting_get(uuid) from public, anon;
grant execute on function public.meeting_list(timestamptz, timestamptz), public.meeting_get(uuid) to authenticated;
revoke all on function public.meeting_create(uuid, jsonb, uuid[]), public.meeting_cancel(uuid, uuid) from public, anon, authenticated;
grant execute on function public.meeting_create(uuid, jsonb, uuid[]), public.meeting_cancel(uuid, uuid) to service_role;
grant select, insert, update, delete on public.calendar_apps, public.calendar_connections, public.meetings, public.meeting_attendees to service_role;

-- "meeting" joins the kinds people can switch off.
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
        if k not in ('assigned', 'mentioned', 'commented', 'watched_changed', 'meeting') or jsonb_typeof(p->field->k) <> 'boolean' then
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

insert into public.schema_migrations (version) values ('20261231230000') on conflict do nothing;
