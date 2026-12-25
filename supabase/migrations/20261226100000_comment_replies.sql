-- WL-15: reply to a comment.
-- A reply is a comment with parent_id set. Threads are one level deep: replying
-- to a reply attaches to the same top-level comment, so a thread never nests.
-- reply_to_id keeps the exact comment that was answered (the top comment or a
-- reply in the thread), so the app can quote it.
-- Replies stay on the parent's ticket. Deleting a comment is soft (deleted_at),
-- so its replies stay; removing the row (ticket purge) removes the replies too.

alter table public.comments add column if not exists parent_id uuid references public.comments(id) on delete cascade;
alter table public.comments add column if not exists reply_to_id uuid references public.comments(id) on delete set null;
create index if not exists comments_parent on public.comments (parent_id) where parent_id is not null;

create or replace function app.comment_parent() returns trigger
language plpgsql set search_path = '' as $$
declare
  p record;
begin
  if new.parent_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.parent_id is not distinct from old.parent_id then
    return new;
  end if;
  if new.parent_id = new.id then
    raise exception 'A comment can''t reply to itself' using errcode = '22023';
  end if;
  select c.work_item_id, c.parent_id into p from public.comments c where c.id = new.parent_id;
  if not found or p.work_item_id <> new.work_item_id then
    raise exception 'The comment you''re replying to isn''t on this ticket' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    new.reply_to_id := new.parent_id;
  end if;
  if p.parent_id is not null then
    new.parent_id := p.parent_id;
  end if;
  return new;
end $$;

drop trigger if exists comments_parent on public.comments;
create trigger comments_parent before insert or update of parent_id on public.comments
  for each row execute function app.comment_parent();

insert into public.schema_migrations (version) values ('20261226100000') on conflict do nothing;
