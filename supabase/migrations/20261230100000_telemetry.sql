-- WL-55: anonymous usage telemetry for self-hosted installs, sent only to the Workloop team.
-- On by default (admin can turn off in Settings). Only daily counts are ever sent; no text, names or emails.

alter table public.workspace_settings
  add column if not exists telemetry_enabled boolean not null default true,
  add column if not exists telemetry_install_id uuid,
  add column if not exists telemetry_last_sent_day date,
  add column if not exists telemetry_next_attempt_at timestamptz,
  add column if not exists telemetry_attempts int not null default 0;

-- Local daily counters for events that cannot be derived from other tables
-- (board views, MCP requests, server errors). Counts only, never who or what.
create table if not exists public.telemetry_counters (
  day date not null,
  feature text not null check (feature in ('board_views', 'mcp_requests', 'errors')),
  count bigint not null default 0,
  primary key (day, feature)
);
alter table public.telemetry_counters enable row level security;
revoke all on public.telemetry_counters from anon, authenticated;

create or replace function public.telemetry_increment(p_feature text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.telemetry_counters (day, feature, count)
  values ((now() at time zone 'utc')::date, p_feature, 1)
  on conflict (day, feature) do update set count = public.telemetry_counters.count + 1
  where p_feature in ('board_views', 'mcp_requests', 'errors');
$$;
revoke all on function public.telemetry_increment(text) from public, anon, authenticated;

insert into public.schema_migrations (version) values ('20261230100000') on conflict do nothing;
