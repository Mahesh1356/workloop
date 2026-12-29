-- WL-62 / WL-70 (security epic WL-61): the rate-limit RPC and app.* helpers
-- must not be callable by anon/authenticated through PostgREST.
-- checkRateLimit now always uses the service client.
revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;

-- anon has no table rights and no policies; it needs no app.* helpers.
-- authenticated keeps its per-function grants from earlier migrations.
revoke execute on all functions in schema app from anon;
