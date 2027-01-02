# Architecture decisions

Short records of the choices that shape Kukkut: what was decided, why, and what it costs. Each is dated and stays as
written; a later decision that replaces one says so.

| # | Decision | Date |
|---|---|---|
| [0001](0001-express-api.md) | Keep a plain Express API next to the React app | 2026-10 |
| [0002](0002-local-retrieval.md) | Search the official documents inside the API, with no vector database | 2026-10 |
| [0003](0003-provider-chain.md) | Answer through a chain: hosted open model, then NVIDIA, then the server's own Qwen | 2026-11-28 |
| [0004](0004-answer-cache-in-postgres.md) | Cache answers in plain Postgres, with farm answers kept to their farm | 2026-11-28 |
| [0005](0005-oracle-cloudflare-hosting.md) | Host for free: Cloudflare Pages, an Oracle Always Free server, Supabase | 2026-11 |
| [0006](0006-honest-defaults.md) | Honest defaults: show sources, mark unverified figures, show a loss as a loss | 2026-10 |
| [0007](0007-guide-voice.md) | The guide speaks with a hosted Indian voice, or the device's own | 2026-12 |
| [0008](0008-server-speech.md) | The server writes down what farmers say, with TinyASR | 2027-01 |
