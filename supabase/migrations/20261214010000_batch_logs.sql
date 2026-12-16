-- Item 19 of docs/next-steps.md: after building, the farmer logs each batch (birds, deaths, feed, what was sold and
-- what it cost) and the app sets it beside the plan. One row per batch, owned by the person who logged it and removed
-- with their account. Written and read only by the API; no client role has access.

create table if not exists public.batch_logs (
  id           uuid        primary key default gen_random_uuid(),
  user_id      uuid        not null references public.app_users (id) on delete cascade,
  placed_on    date        not null,
  birds_placed integer     not null check (birds_placed between 1 and 1000000),
  deaths       integer     not null default 0 check (deaths >= 0),
  feed_kg      numeric     check (feed_kg >= 0),
  sold_kg      numeric     check (sold_kg >= 0),
  eggs         integer     check (eggs >= 0),
  money_in_inr numeric     check (money_in_inr >= 0),
  costs_inr    numeric     check (costs_inr >= 0),
  notes        text        check (char_length(notes) <= 500),
  created_at   timestamptz not null default now(),
  constraint batch_logs_deaths_within_flock check (deaths <= birds_placed)
);

create index if not exists batch_logs_user_placed on public.batch_logs (user_id, placed_on desc);

alter table public.batch_logs enable row level security;
revoke all on public.batch_logs from anon, authenticated;
