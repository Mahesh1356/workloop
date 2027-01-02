-- Whether the signed-in person has a verified two-step factor, read from the database.
-- The API used to read this from the session cookie's user object, which Supabase warns can't be
-- trusted on the server (and which logged a warning on every request).
create or replace function public.my_mfa_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;

revoke all on function public.my_mfa_enabled() from public, anon;
grant execute on function public.my_mfa_enabled() to authenticated;

insert into public.schema_migrations (version) values ('20270102110000') on conflict do nothing;
