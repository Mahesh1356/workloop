-- Per-token permissions for the AI connection: read (always), write (create
-- and change) and delete. People pick them when they make a token.

alter table public.personal_access_tokens add column if not exists scopes text[] not null default '{read,write}'
  check (scopes <@ array['read', 'write', 'delete']::text[] and 'read' = any(scopes));
grant select (scopes) on public.personal_access_tokens to authenticated;

create or replace function public.mcp_resolve_token(p_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'token_id', t.id, 'user_id', p.user_id, 'email', p.email, 'display_name', p.display_name,
    'role', p.workspace_role, 'last_used_at', t.last_used_at, 'scopes', t.scopes,
    'allowed', app.mcp_allowed(p.user_id),
    'read_only', coalesce((select w.mcp_read_only from public.workspace_settings w where w.id = 1), false),
    'require_mfa', coalesce((select w.require_mfa from public.workspace_settings w where w.id = 1), false))
  from public.personal_access_tokens t
  join public.profiles p on p.user_id = t.user_id and p.deactivated_at is null
  where t.token_hash = p_hash and t.revoked_at is null and (t.expires_at is null or t.expires_at > now())
$$;

-- The admin list shows what people's tokens may do.
create or replace function public.mcp_token_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not app.is_admin() then '[]'::jsonb else coalesce(jsonb_agg(x order by x->>'display_name'), '[]'::jsonb) end
  from (
    select jsonb_build_object('user_id', p.user_id, 'display_name', p.display_name, 'tokens', count(*), 'last_used_at', max(t.last_used_at),
      'can_write', bool_or('write' = any(t.scopes)), 'can_delete', bool_or('delete' = any(t.scopes))) x
    from public.personal_access_tokens t join public.profiles p on p.user_id = t.user_id
    where t.revoked_at is null and (t.expires_at is null or t.expires_at > now())
    group by p.user_id, p.display_name
  ) s
$$;

insert into public.schema_migrations (version) values ('20261222150000') on conflict do nothing;
