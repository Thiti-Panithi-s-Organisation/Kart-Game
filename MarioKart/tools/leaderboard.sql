-- Accounts, the world leaderboards and online rooms (src/account.js, src/leaderboard.js, src/net.js).
-- Run this in the Supabase dashboard: SQL Editor, New query, paste all of it, Run. It is safe to
-- run again, and it upgrades the first version (anonymous laps) in place.
--
-- Only signed-in players can add times, and only as themselves. The boards show one row per
-- account: its best. Laps from before accounts stay in the table but are not shown.

-- --- Accounts: the name each player goes by, everywhere in the game ---

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 2 and 16 and name = btrim(name)),
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_name_key on public.profiles (lower(name));

alter table public.profiles enable row level security;
drop policy if exists "Anyone can read names" on public.profiles;
create policy "Anyone can read names" on public.profiles for select to anon, authenticated using (true);
drop policy if exists "Players make their own name" on public.profiles;
create policy "Players make their own name" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
drop policy if exists "Players change their own name" on public.profiles;
create policy "Players change their own name" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert (id, name), update (name) on public.profiles to authenticated;

-- --- Fastest laps ---

create table if not exists public.laps (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  map text not null check (char_length(map) between 1 and 32),
  class text not null check (class in ('club', 'pro', 'hyper')),
  ms integer not null check (ms between 5000 and 900000) -- a lap from 5 seconds to 15 minutes
);
-- From the first version: names typed in, no accounts. Kept, but no longer needed or shown.
alter table public.laps add column if not exists name text;
alter table public.laps add column if not exists player text;
alter table public.laps alter column name drop not null;
alter table public.laps alter column player drop not null;
alter table public.laps add column if not exists user_id uuid references auth.users on delete cascade default auth.uid();
create index if not exists laps_board on public.laps (map, class, user_id, ms);

alter table public.laps enable row level security;
drop policy if exists "Anyone can read laps" on public.laps;
create policy "Anyone can read laps" on public.laps for select to anon, authenticated using (true);
drop policy if exists "Anyone can add a lap" on public.laps;
drop policy if exists "Players add their own laps" on public.laps;
create policy "Players add their own laps" on public.laps for insert to authenticated
  with check (user_id = (select auth.uid()));
revoke all on public.laps from anon, authenticated;
grant select on public.laps to anon, authenticated;
grant insert (map, class, ms, user_id) on public.laps to authenticated;

-- --- Fastest races (start to finish) ---

create table if not exists public.races (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  map text not null check (char_length(map) between 1 and 32),
  class text not null check (class in ('club', 'pro', 'hyper')),
  laps smallint not null check (laps between 1 and 9),
  ms integer not null check (ms between 5000 and 3600000) -- 5 seconds to an hour
);
create index if not exists races_board on public.races (map, class, user_id, ms);

alter table public.races enable row level security;
drop policy if exists "Anyone can read races" on public.races;
create policy "Anyone can read races" on public.races for select to anon, authenticated using (true);
drop policy if exists "Players add their own races" on public.races;
create policy "Players add their own races" on public.races for insert to authenticated
  with check (user_id = (select auth.uid()));
revoke all on public.races from anon, authenticated;
grant select on public.races to anon, authenticated;
grant insert (map, class, laps, ms, user_id) on public.races to authenticated;

-- --- The boards: each account's best, fastest first, top 50 ---

drop function if exists public.top_laps(text, text);
create function public.top_laps(p_map text, p_class text)
returns table (name text, ms integer, user_id uuid, created_at timestamptz)
language sql stable
set search_path = ''
as $$
  select p.name, b.ms, b.user_id, b.created_at
  from (
    select distinct on (l.user_id) l.user_id, l.ms, l.created_at
    from public.laps l
    where l.map = p_map and l.class = p_class and l.user_id is not null
    order by l.user_id, l.ms, l.created_at
  ) b
  join public.profiles p on p.id = b.user_id
  order by b.ms, b.created_at
  limit 50;
$$;
grant execute on function public.top_laps(text, text) to anon, authenticated;

drop function if exists public.top_races(text, text);
create function public.top_races(p_map text, p_class text)
returns table (name text, ms integer, user_id uuid, created_at timestamptz)
language sql stable
set search_path = ''
as $$
  select p.name, b.ms, b.user_id, b.created_at
  from (
    select distinct on (r.user_id) r.user_id, r.ms, r.created_at
    from public.races r
    where r.map = p_map and r.class = p_class
    order by r.user_id, r.ms, r.created_at
  ) b
  join public.profiles p on p.id = b.user_id
  order by b.ms, b.created_at
  limit 50;
$$;
grant execute on function public.top_races(text, text) to anon, authenticated;

-- --- Online rooms: only signed-in players can open or join one ---
-- The game uses private Realtime channels named kart-room-<code> to find each other; the race
-- itself then goes directly between the players' browsers.

drop policy if exists "Signed-in players read race rooms" on realtime.messages;
create policy "Signed-in players read race rooms" on realtime.messages for select to authenticated
  using (realtime.topic() like 'kart-room-%' and realtime.messages.extension in ('broadcast', 'presence'));
drop policy if exists "Signed-in players write race rooms" on realtime.messages;
create policy "Signed-in players write race rooms" on realtime.messages for insert to authenticated
  with check (realtime.topic() like 'kart-room-%' and realtime.messages.extension in ('broadcast', 'presence'));
