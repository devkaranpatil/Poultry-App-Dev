-- Farm manager (docs/superpowers/specs/2026-12-24-farm-manager-design.md): what happens on a farm after it is built.
-- Everything belongs to a saved farm and goes with it. Written and read only by the API, which checks who asks;
-- no client role has access. No table here holds money.

-- One batch of birds in one shed; closed when they are sold.
create table if not exists public.farm_flocks (
  id           uuid        primary key default gen_random_uuid(),
  farm_id      uuid        not null references public.saved_configurations (id) on delete cascade,
  bird_type    text        not null check (char_length(bird_type) between 1 and 40),
  shed_no      integer     not null default 1 check (shed_no between 1 and 100),
  placed_on    date        not null,
  birds_placed integer     not null check (birds_placed between 1 and 1000000),
  closed_on    date        check (closed_on >= placed_on),
  created_at   timestamptz not null default now()
);
create index if not exists farm_flocks_farm on public.farm_flocks (farm_id, placed_on desc);
-- A shed holds one flock at a time.
create unique index if not exists farm_flocks_one_running on public.farm_flocks (farm_id, bird_type, shed_no) where closed_on is null;

create table if not exists public.flock_days (
  flock_id   uuid        not null references public.farm_flocks (id) on delete cascade,
  day        date        not null,
  deaths     integer     not null default 0 check (deaths between 0 and 1000000),
  feed_kg    numeric     check (feed_kg between 0 and 1000000),
  eggs       integer     check (eggs between 0 and 1000000),
  note       text        check (char_length(note) <= 300),
  -- The worker's name as the farmer wrote it; null for the farmer.
  entered_by text        check (char_length(entered_by) <= 60),
  updated_at timestamptz not null default now(),
  primary key (flock_id, day)
);

create table if not exists public.flock_vaccinations (
  flock_id uuid    not null references public.farm_flocks (id) on delete cascade,
  -- The first day of age in the schedule of shared/poultry-norms.json, which names one vaccination.
  from_day integer not null check (from_day between 0 and 2000),
  done_on  date    not null,
  done_by  text    check (char_length(done_by) <= 60),
  primary key (flock_id, from_day)
);

create table if not exists public.farm_stock (
  id         uuid        primary key default gen_random_uuid(),
  farm_id    uuid        not null references public.saved_configurations (id) on delete cascade,
  kind       text        not null check (kind in ('feed', 'other')),
  name       text        not null check (char_length(name) between 1 and 60),
  unit       text        not null check (unit in ('kg', 'bags', 'litres', 'doses', 'pieces')),
  low_at     numeric     check (low_at between 0 and 1000000),
  -- Feed written in a day is taken off from this day on.
  started_on date        not null,
  created_at timestamptz not null default now(),
  constraint farm_stock_feed_in_kg check (kind <> 'feed' or unit = 'kg')
);
create index if not exists farm_stock_farm on public.farm_stock (farm_id);
create unique index if not exists farm_stock_one_feed on public.farm_stock (farm_id) where kind = 'feed';

create table if not exists public.farm_stock_moves (
  id         uuid        primary key default gen_random_uuid(),
  stock_id   uuid        not null references public.farm_stock (id) on delete cascade,
  day        date        not null,
  change     numeric     not null check (change between -1000000 and 1000000 and change <> 0),
  entered_by text        check (char_length(entered_by) <= 60),
  created_at timestamptz not null default now()
);
create index if not exists farm_stock_moves_stock on public.farm_stock_moves (stock_id, created_at desc);

-- People who help on a farm. They join with a link that works once and have no account; only hashes are kept.
create table if not exists public.farm_workers (
  id                uuid        primary key default gen_random_uuid(),
  farm_id           uuid        not null references public.saved_configurations (id) on delete cascade,
  name              text        not null check (char_length(name) between 1 and 60),
  invite_hash       text        unique,
  invite_expires_at timestamptz,
  token_hash        text        unique,
  joined_at         timestamptz,
  last_seen_at      timestamptz,
  created_at        timestamptz not null default now()
);
create index if not exists farm_workers_farm on public.farm_workers (farm_id);

alter table public.farm_flocks enable row level security;
alter table public.flock_days enable row level security;
alter table public.flock_vaccinations enable row level security;
alter table public.farm_stock enable row level security;
alter table public.farm_stock_moves enable row level security;
alter table public.farm_workers enable row level security;
revoke all on public.farm_flocks, public.flock_days, public.flock_vaccinations, public.farm_stock, public.farm_stock_moves, public.farm_workers from anon, authenticated;
