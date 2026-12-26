-- Forms: publish, and unpublished changes.
-- A new form is a draft until someone presses Publish: its link shows "not published yet".
-- Once published, edits to the title, description and questions are kept in `draft`
-- (saved, but not live) until Publish changes copies them over. Settings (sharing,
-- tickets, thank-you text, open/closed) still apply straight away.

alter table public.forms
  add column if not exists published_at timestamptz,
  add column if not exists draft jsonb check (draft is null or jsonb_typeof(draft) = 'object');

-- Forms made before this change were already live.
update public.forms set published_at = created_at where published_at is null;

-- Store one response: also refuse forms that aren't published yet.
create or replace function public.submit_form_response(p_form uuid, p_answers jsonb, p_user uuid,
  p_source text default 'web', p_ip_hash text default null, p_meta jsonb default '{}'::jsonb)
returns public.form_responses
language plpgsql volatile security definer set search_path = '' as $$
declare
  f public.forms;
  r public.form_responses;
begin
  select * into f from public.forms where id = p_form and deleted_at is null for update;
  if f.id is null then raise exception 'Form not found' using errcode = 'P0002'; end if;
  if f.published_at is null then raise exception 'This form isn''t published yet' using errcode = 'WL409'; end if;
  if not f.accepting then raise exception 'This form isn''t taking responses right now' using errcode = 'WL409'; end if;
  update public.forms set response_count = response_count + 1, last_response_at = now() where id = f.id
    returning response_count into f.response_count;
  insert into public.form_responses (form_id, number, answers, submitted_by, source, source_meta, ip_hash)
  values (f.id, f.response_count, coalesce(p_answers, '{}'::jsonb), p_user, coalesce(p_source, 'web'), coalesce(p_meta, '{}'::jsonb), p_ip_hash)
  returning * into r;
  return r;
end $$;
revoke execute on function public.submit_form_response(uuid, jsonb, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.submit_form_response(uuid, jsonb, uuid, text, text, jsonb) to service_role;

insert into public.schema_migrations (version) values ('20261228090000') on conflict do nothing;
