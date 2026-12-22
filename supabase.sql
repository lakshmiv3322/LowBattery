create table if not exists public.daily_scores (
  id bigint generated always as identity primary key,
  name text not null default 'YOU',
  score integer not null,
  day date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists daily_scores_day_score_idx
  on public.daily_scores (day desc, score desc);
