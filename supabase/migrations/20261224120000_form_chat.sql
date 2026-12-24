-- Filling forms from Slack and Microsoft Teams.
--
-- A form manager sends a form to a Slack channel or a Teams conversation; people press
-- "Fill form" and answer in a Slack window or a Teams card. The response is saved as the
-- Workloop person with the same email address, or (public forms only) as an outside
-- sender with their chat name. form_responses.source says slack or teams.
--
-- Teams bots can only post where they have been added, so the bot remembers the
-- conversations it has seen (from installs and messages). Only the server reads this.

create table public.chat_conversations (
  provider text not null check (provider in ('teams')),
  conversation_id text not null check (char_length(conversation_id) between 1 and 300),
  name text not null default '' check (char_length(name) <= 200),
  kind text not null default 'channel' check (kind in ('channel', 'groupChat', 'personal')),
  service_url text not null check (char_length(service_url) <= 300),
  tenant_id text check (char_length(tenant_id) <= 100),
  last_seen_at timestamptz not null default now(),
  primary key (provider, conversation_id)
);
alter table public.chat_conversations enable row level security;
-- No policies: only the server (service role) reads or writes it.

-- The "From form" block names chat senders who have no Workloop account.
create or replace function public.item_form_source(p_item uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  w record;
  out jsonb;
begin
  select id, project_id, form_id, form_response_id into w from public.work_items where id = p_item;
  if w.id is null or w.form_id is null or not app.can_view_project(w.project_id) then return null; end if;
  select jsonb_build_object(
    'form_id', w.form_id,
    'form_title', coalesce(f.title, 'Deleted form'),
    'form_deleted', f.id is null or f.deleted_at is not null,
    'response_id', r.id,
    'response_number', r.number,
    'source', coalesce(r.source, 'web'),
    'submitted_at', r.created_at,
    'submitted_by', case when r.submitted_by is null then null else (
      select jsonb_build_object('user_id', pr.user_id, 'display_name', pr.display_name, 'avatar_path', pr.avatar_path)
      from public.profiles pr where pr.user_id = r.submitted_by) end,
    'public_visitor', r.id is not null and r.submitted_by is null and r.source = 'web',
    -- Someone in Slack or Teams without a Workloop account: the chat name they had.
    'sender_name', case when r.submitted_by is null then nullif(left(r.source_meta->>'name', 100), '') end,
    'automatic', r.id is not null and r.ticket_created_by is null,
    'can_open', f.id is not null and f.deleted_at is null and app.can_manage_form(f.id)
  ) into out
  from (select 1) one
  left join public.forms f on f.id = w.form_id
  left join public.form_responses r on r.id = w.form_response_id;
  return out;
end $$;

insert into public.schema_migrations (version) values ('20261224120000') on conflict do nothing;
