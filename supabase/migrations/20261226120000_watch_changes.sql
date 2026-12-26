-- WL-8: tell watchers what changed on a ticket.
--
-- Before: watchers got a notice only when the status changed or the ticket was
-- deleted, and it just said "updated". Now title and description edits count
-- too, each notice records what changed ("title", "description", "status",
-- "deleted", "restored"), and quick edits by the same person are grouped into
-- the notice that's already there instead of adding another.

alter table public.notifications add column if not exists changes text[] not null default '{}';

-- What a ticket update changed, in a fixed order. Board moves, ranks and other
-- fields don't count: watchers only hear about things worth reading.
create or replace function app.item_changes(o public.work_items, n public.work_items) returns text[]
language sql immutable set search_path = '' as $$
  select array_remove(array[
    case when n.title is distinct from o.title then 'title' end,
    case when n.description is distinct from o.description then 'description' end,
    case when n.status_id is distinct from o.status_id then 'status' end,
    case when n.deleted_at is not null and o.deleted_at is null then 'deleted' end,
    case when n.deleted_at is null and o.deleted_at is not null then 'restored' end
  ], null)
$$;

-- Two change lists as one, in the same fixed order. Deleting and then undoing
-- within the same notice cancels out.
create or replace function app.merge_changes(a text[], b text[]) returns text[]
language sql immutable set search_path = '' as $$
  with both_ as (select coalesce(a, '{}') || coalesce(b, '{}') as all_)
  select coalesce(array_agg(c order by ord), '{}')
  from both_, unnest(array['title', 'description', 'status', 'deleted', 'restored']) with ordinality as k(c, ord)
  where c = any(all_)
    and not (c in ('deleted', 'restored') and 'deleted' = any(all_) and 'restored' = any(all_))
$$;

-- Edits by the same person within this window join the notice that's already
-- there, as long as the watcher hasn't read it yet.
create or replace function app.watch_group_window() returns interval
language sql immutable set search_path = '' as $$ select interval '10 minutes' $$;

create or replace function app.notify_item_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := app.uid();
  k text := (select key from public.projects where id = new.project_id);
  t text := k || '-' || new.number || ' ' || new.title;
  changed text[];
  assignee_changed boolean := tg_op = 'UPDATE' and new.assignee_id is distinct from old.assignee_id;
  w record;
  existing record;
  merged text[];
begin
  if new.assignee_id is not null and new.assignee_id is distinct from me
     and (tg_op = 'INSERT' or assignee_changed) then
    insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id)
    values (new.assignee_id, 'assigned', 'work_item', new.id, t, me);
  end if;

  if tg_op = 'UPDATE' then
    changed := app.item_changes(old, new);
    if cardinality(changed) > 0 then
      for w in
        select wt.user_id from public.watchers wt
        where wt.work_item_id = new.id
          and wt.user_id is distinct from me
          -- someone assigned in this same edit already gets "assigned you"
          and not (assignee_changed and wt.user_id is not distinct from new.assignee_id)
          and app.project_role_for(wt.user_id, new.project_id) is not null
      loop
        select n.id, n.changes into existing
        from public.notifications n
        where n.user_id = w.user_id and n.kind = 'watched_changed' and n.entity_type = 'work_item'
          and n.entity_id = new.id and n.actor_id is not distinct from me and n.read_at is null
          -- Not one that's already gone out by email: a later edit gets its own notice, so it's emailed too.
          and n.emailed_at is null
          and n.created_at > now() - app.watch_group_window()
        order by n.created_at desc
        limit 1
        for update;

        if found then
          merged := app.merge_changes(existing.changes, changed);
          if cardinality(merged) = 0 then
            delete from public.notifications where id = existing.id;
          else
            -- Grouped: same notice, moved to the top. No second pop-up or push.
            update public.notifications
               set changes = merged, title = t, created_at = now()
             where id = existing.id;
          end if;
        else
          insert into public.notifications (user_id, kind, entity_type, entity_id, title, actor_id, changes)
          values (w.user_id, 'watched_changed', 'work_item', new.id, t, me, changed);
        end if;
      end loop;
    end if;
  end if;

  -- reporters and assignees watch automatically
  if tg_op = 'INSERT' then
    insert into public.watchers (work_item_id, user_id)
    select new.id, u from unnest(array[new.reporter_id, new.assignee_id]) u where u is not null
    on conflict do nothing;
  elsif new.assignee_id is not null and assignee_changed then
    insert into public.watchers (work_item_id, user_id) values (new.id, new.assignee_id) on conflict do nothing;
  end if;
  return null;
end $$;

-- The inbox, pop-ups and push all need to know what changed.
create or replace view public.my_notifications with (security_invoker = true) as
  select n.id, n.user_id, n.kind, n.entity_type, n.entity_id, n.title, n.actor_id, n.read_at, n.created_at,
    p.key as project_key, wi.number as item_number, wi.title as item_title, d.space_id as doc_space_id,
    a.display_name as actor_name, a.avatar_path as actor_avatar_path, n.changes
  from public.notifications n
  left join public.profiles a on a.user_id = n.actor_id
  left join public.work_items wi on n.entity_type = 'work_item' and wi.id = n.entity_id
  left join public.projects p on p.id = wi.project_id
  left join public.docs d on n.entity_type = 'doc' and d.id = n.entity_id;

grant select on public.my_notifications to authenticated;

create or replace function app.broadcast_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
begin
  select jsonb_build_object(
    'id', new.id, 'kind', new.kind, 'title', new.title, 'entity_type', new.entity_type, 'entity_id', new.entity_id,
    'created_at', new.created_at, 'actor_name', a.display_name, 'project_key', p.key, 'item_number', wi.number,
    'doc_space_id', d.space_id, 'changes', to_jsonb(new.changes))
  into payload
  from (select 1) one
  left join public.profiles a on a.user_id = new.actor_id
  left join public.work_items wi on new.entity_type = 'work_item' and wi.id = new.entity_id
  left join public.projects p on p.id = wi.project_id
  left join public.docs d on new.entity_type = 'doc' and d.id = new.entity_id;
  begin
    perform realtime.send(payload, 'notification', 'user:' || new.user_id::text, true);
  exception when others then
    null; -- live updates are best effort; the inbox and polling still work
  end;
  return null;
end $$;

-- Push needs the changes too; the result columns change, so drop and recreate.
drop function if exists public.claim_push_batch(int);
create function public.claim_push_batch(p_limit int default 50)
returns table (
  id uuid, user_id uuid, kind text, title text, entity_type text, entity_id uuid, created_at timestamptz,
  actor_name text, project_key text, item_number int, doc_space_id uuid, prefs jsonb, subscriptions jsonb,
  changes text[]
) language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  with picked as (
    select n.id from public.notifications n
    where n.pushed_at is null and n.created_at > now() - interval '10 minutes'
      and exists (select 1 from public.push_subscriptions s where s.user_id = n.user_id)
    order by n.created_at
    limit least(greatest(p_limit, 1), 200)
    for update of n skip locked
  ), claimed as (
    update public.notifications n set pushed_at = now() from picked where n.id = picked.id
    returning n.id, n.user_id, n.kind, n.title, n.entity_type, n.entity_id, n.created_at, n.actor_id, n.changes
  )
  select c.id, c.user_id, c.kind, c.title, c.entity_type, c.entity_id, c.created_at,
    a.display_name, p.key, wi.number, d.space_id, coalesce(pr.notification_prefs, '{}'::jsonb),
    (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
       from public.push_subscriptions s where s.user_id = c.user_id),
    c.changes
  from claimed c
  left join public.profiles pr on pr.user_id = c.user_id
  left join public.profiles a on a.user_id = c.actor_id
  left join public.work_items wi on c.entity_type = 'work_item' and wi.id = c.entity_id
  left join public.projects p on p.id = wi.project_id
  left join public.docs d on c.entity_type = 'doc' and d.id = c.entity_id;
end $$;
revoke execute on function public.claim_push_batch(int) from public, anon, authenticated;
grant execute on function public.claim_push_batch(int) to service_role;

-- Emails say what changed too ("changed the title of"): the claim now includes each notice's changes.
-- Claim due emails with what to put in them. Notices read since the email was
-- queued are left out (the sender skips an email with nothing left).
create or replace function public.email_digest_claim(p_limit int default 20)
returns table (id uuid, user_id uuid, email text, display_name text, prefs jsonb, attempts int, items jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.email_connection c where c.id and c.enabled and c.status = 'ok') then return; end if;
  return query
  with due as (
    select d.id from public.email_digests d
     where d.status in ('pending', 'failed') and d.next_attempt_at <= now()
     order by d.created_at
     limit least(greatest(p_limit, 1), 100)
       for update skip locked
  ), claimed as (
    update public.email_digests d
       set status = 'sending', attempts = d.attempts + 1, next_attempt_at = now() + interval '5 minutes'
      from due where d.id = due.id
    returning d.*
  )
  select c.id, c.user_id, pr.email, pr.display_name, coalesce(pr.notification_prefs, '{}'::jsonb), c.attempts,
    (select coalesce(jsonb_agg(jsonb_build_object(
              'id', n.id, 'kind', n.kind, 'title', n.title, 'entity_type', n.entity_type, 'entity_id', n.entity_id,
              'created_at', n.created_at, 'actor_name', a.display_name, 'project_key', p.key,
              'item_number', wi.number, 'doc_space_id', dc.space_id, 'changes', n.changes) order by n.created_at), '[]'::jsonb)
       from public.notifications n
       left join public.profiles a on a.user_id = n.actor_id
       left join public.work_items wi on n.entity_type = 'work_item' and wi.id = n.entity_id
       left join public.projects p on p.id = wi.project_id
       left join public.docs dc on n.entity_type = 'doc' and dc.id = n.entity_id
      where n.id = any (c.notification_ids) and n.read_at is null)
  from claimed c
  join public.profiles pr on pr.user_id = c.user_id;
end $$;

revoke execute on function public.email_digest_claim(int) from public, anon, authenticated;
grant execute on function public.email_digest_claim(int) to service_role;

insert into public.schema_migrations (version) values ('20261226120000') on conflict do nothing;
