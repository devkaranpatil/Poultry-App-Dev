# 0004: Cache answers in plain Postgres, with farm answers kept to their farm

Status: accepted (2026-11-28)

## Context

Many people ask the same general questions ("space per broiler", "brooder temperature"). Each hosted answer uses up a
free quota and each local answer takes a minute. But an answer about *my farm* quotes that farm's figures and must
never be shown to anyone else.

## Decision

`ai_answer_cache` lives in the same Postgres (Supabase) and holds two kinds of entries:

- **general:** keyed by language, state and bird type; matched on the normalised question or, failing that, on
  embedding similarity (0.92 by default). Embeddings are stored as `real[]` and compared in the API.
- **project:** keyed by language and a hash of every figure of the farm, so two farms that differ in any number never
  share an answer.

Only a conversation's first question is cached; follow-ups and what-if questions never are. Answers that were cut off
are not stored. A 👎 removes the entry and puts it on the admin review list. Entries expire after 30 days and are
invalidated when the documents or the prompt code change (`version_tag`).

## Why not Redis or pgvector

One fewer service; the free tiers are enough. PGlite in CI has no pgvector, and the cache is small enough to compare
in memory.

## Consequences

- A cached repeat answers in about 1 s. The admin page shows the hit rate and saved answers per provider.
- A test checks that two similar questions about different farms never share an answer.
