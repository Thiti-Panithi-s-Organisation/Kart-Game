-- The world leaderboard (src/leaderboard.js). Run this once in the Supabase dashboard:
-- SQL Editor, New query, paste all of it, Run.
--
-- Anyone with the page can read the times and add new ones. Nobody can change or delete them
-- from the page (only you, from the dashboard).

create table if not exists public.laps (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  map text not null check (char_length(map) between 1 and 32),
  class text not null check (class in ('club', 'pro', 'hyper')),
  name text not null check (char_length(name) between 1 and 16),
  player text not null check (char_length(player) between 1 and 64),
  ms integer not null check (ms between 5000 and 900000) -- a lap from 5 seconds to 15 minutes
);

create index if not exists laps_board on public.laps (map, class, ms);

alter table public.laps enable row level security;

drop policy if exists "Anyone can read laps" on public.laps;
create policy "Anyone can read laps" on public.laps for select to anon, authenticated using (true);

drop policy if exists "Anyone can add a lap" on public.laps;
create policy "Anyone can add a lap" on public.laps for insert to anon, authenticated with check (true);

revoke all on public.laps from anon, authenticated;
grant select, insert on public.laps to anon, authenticated;

-- The top 50 for one map and engine class: each player's best lap, fastest first.
create or replace function public.top_laps(p_map text, p_class text)
returns table (name text, ms integer, player text, created_at timestamptz)
language sql stable
set search_path = ''
as $$
  select b.name, b.ms, b.player, b.created_at
  from (
    select distinct on (l.player) l.name, l.ms, l.player, l.created_at
    from public.laps l
    where l.map = p_map and l.class = p_class
    order by l.player, l.ms, l.created_at
  ) b
  order by b.ms, b.created_at
  limit 50;
$$;

grant execute on function public.top_laps(text, text) to anon, authenticated;
