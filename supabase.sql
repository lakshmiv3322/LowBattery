create table if not exists public.scores (
  id bigint generated always as identity primary key,
  day_ist date not null,
  mode text not null check (mode in ('daily', 'overstimulated')),
  nickname text not null check (char_length(btrim(nickname)) between 2 and 16),
  score integer not null check (score between 0 and 1000000),
  time_ms integer not null check (time_ms between 0 and 60000),
  created_at timestamptz not null default now()
);

create index if not exists scores_day_mode_rank_idx
  on public.scores (day_ist, mode, score desc, time_ms asc, created_at asc);

alter table public.scores enable row level security;

revoke all on public.scores from anon, authenticated;
grant select on public.scores to anon, authenticated;
grant all on public.scores to service_role;

drop policy if exists "Scores are publicly readable" on public.scores;
create policy "Scores are publicly readable"
  on public.scores
  for select
  to anon, authenticated
  using (true);
