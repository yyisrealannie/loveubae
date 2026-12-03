-- His like is independent of the user's liked toggle.
alter table public.milk_moments_posts add column if not exists partner_liked boolean not null default false;
create or replace function milk_private.moments_first_comment_like()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.author = 'self' and new.partner_comment_done and not old.partner_comment_done then
    new.partner_liked := true;
  end if;
  return new;
end;
$$;
revoke all on function milk_private.moments_first_comment_like() from public, anon, authenticated;
drop trigger if exists moments_first_comment_like on public.milk_moments_posts;
create trigger moments_first_comment_like before update of partner_comment_done on public.milk_moments_posts
for each row execute function milk_private.moments_first_comment_like();
