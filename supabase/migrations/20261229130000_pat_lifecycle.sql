-- WL-66: personal access tokens always expire and default to read-only.
-- Existing never-expiring tokens get 90 days from now so nobody is cut off
-- without warning; after that every token has an expiry (max 365 days,
-- enforced by the API).
update public.personal_access_tokens
set expires_at = now() + interval '90 days'
where expires_at is null and revoked_at is null;

update public.personal_access_tokens
set expires_at = created_at + interval '90 days'
where expires_at is null;

alter table public.personal_access_tokens
  alter column expires_at set not null,
  alter column scopes set default '{read}';

insert into public.schema_migrations (version) values ('20261229130000') on conflict do nothing;
