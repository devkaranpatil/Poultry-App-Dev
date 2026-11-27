-- Answers the assistant has already given, so a repeated question costs no model call, and the questions people
-- ask, so the most asked can be answered ahead of time. Written only by the API; no client role has access.
-- Embeddings are real[] (compared in the API) because the PGlite used in development and CI has no pgvector.

create table if not exists public.ai_answer_cache (
  id           uuid        primary key default gen_random_uuid(),
  kind         text        not null check (kind in ('general', 'project')),
  context_key  text        not null,   -- general: language|state|bird; project: language|hash of every project figure
  language     text        not null,   -- the answer's language (English, Hindi, Marathi)
  question     text        not null,
  norm         text        not null,   -- the question lower-cased without punctuation
  embedding    real[],
  answer       text        not null,
  trailer      jsonb       not null default '{}'::jsonb,
  provider     text        not null,
  model        text,
  version_tag  text        not null,   -- changes with the documents and the prompt code
  hits         integer     not null default 0,
  upvotes      integer     not null default 0,
  removed      boolean     not null default false,
  flagged_at   timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists ai_answer_cache_lookup on public.ai_answer_cache (context_key, norm) where not removed;
create index if not exists ai_answer_cache_recent on public.ai_answer_cache (context_key, created_at desc) where not removed;

create table if not exists public.ai_question_stats (
  norm          text        not null,
  locale        text        not null,
  state         text        not null default '',
  bird_type     text        not null default '',
  district      text        not null default '',
  question      text        not null,
  asked         integer     not null default 0,
  last_asked_at timestamptz not null default now(),
  primary key (norm, locale, state, bird_type)
);

alter table public.ai_answer_cache   enable row level security;
alter table public.ai_question_stats enable row level security;
revoke all on public.ai_answer_cache, public.ai_question_stats from anon, authenticated;
