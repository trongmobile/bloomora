-- Bloomora community votes: the "have you grown this flower?" poll on species pages and the
-- "was this useful?" heart on guides. See docs/COMMUNITY.md.
--
-- Run once in the Supabase SQL editor (or `supabase db push`). Running it again is safe.
--
-- What is stored: one row per browser per question, with the answer and a random voter id that
-- the browser made up and keeps in its own localStorage, so a visitor can change or take back an
-- answer. No name, email, IP address or account.
--
-- Access: the table itself is closed to the public API (RLS on, no policies, no grants). Visitors
-- only reach it through the two functions below, which run as their owner (SECURITY DEFINER):
--   vote_counts(target)              -> {"grown": 12, "trying": 3}
--   cast_vote(target, voter, choice) -> the same counts after the vote; choice null takes it back
-- Voter ids never leave the database, so nobody can change or remove someone else's answer.

create table if not exists public.votes (
  -- "flower:<species id>" or "article:<translation key>": the same for the vi and en pages.
  target text not null,
  voter uuid not null,
  choice text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (target, voter),
  constraint votes_target_format check (
    char_length(target) <= 80 and target ~ '^(flower|article):[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint votes_choice_valid check (
    (split_part(target, ':', 1) = 'flower' and choice in ('grown', 'trying'))
    or (split_part(target, ':', 1) = 'article' and choice = 'helpful')
  )
);

-- For the site-wide write limit in cast_vote.
create index if not exists votes_updated_at_idx on public.votes (updated_at);

alter table public.votes enable row level security;
revoke all on table public.votes from public, anon, authenticated;

create or replace function public.vote_counts(p_target text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(c.choice, c.n), '{}'::jsonb)
  from (
    select v.choice, count(*) as n
    from public.votes v
    where v.target = p_target
    group by v.choice
  ) c;
$$;

create or replace function public.cast_vote(p_target text, p_voter uuid, p_choice text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_voter is null then
    raise exception 'voter is required' using errcode = '22004';
  end if;

  if p_choice is null then
    delete from public.votes v where v.target = p_target and v.voter = p_voter;
  else
    -- A soft brake against scripts: at most 120 new or changed answers a minute across the whole
    -- site. Real visitors never get near it; PostgREST turns PT429 into HTTP 429.
    if (select count(*) from public.votes v where v.updated_at > now() - interval '1 minute') >= 120 then
      raise exception 'too many votes, try again in a minute' using errcode = 'PT429';
    end if;

    insert into public.votes as v (target, voter, choice)
    values (p_target, p_voter, p_choice)
    on conflict (target, voter) do update
      set choice = excluded.choice, updated_at = now()
      where v.choice is distinct from excluded.choice;
  end if;

  return public.vote_counts(p_target);
end;
$$;

revoke all on function public.vote_counts(text) from public;
revoke all on function public.cast_vote(text, uuid, text) from public;
grant execute on function public.vote_counts(text) to anon, authenticated;
grant execute on function public.cast_vote(text, uuid, text) to anon, authenticated;
