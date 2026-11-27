-- Counters for the AI limits: questions per user or IP per India day, and hosted model calls per month.
-- Written only by the API (service connection); no client role may read or change them.

create table if not exists public.ai_usage (
  period     text        not null,  -- 'day:2026-11-29' (India date) or 'month:2026-11'
  subject    text        not null,  -- 'user:<app user id>', 'ip:<address>' or 'hosted'
  count      integer     not null default 0,
  updated_at timestamptz not null default now(),
  primary key (period, subject)
);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
