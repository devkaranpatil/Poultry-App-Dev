# 0001: Keep a plain Express API next to the React app

Status: accepted (2026-10)

## Context

Kukkut began as a polyhouse planner with a React (Vite) frontend and an Express backend. The poultry calculations
must give the same figures in the browser (instant feedback while designing) and on the server (the AI advisor and
the reports must quote numbers the server computed, not numbers a client sent). The AI needs a long-lived process to
hold models and a document index in memory.

## Decision

Keep Express (now Express 5, CommonJS) as one process that serves the calculator, risk, saved farms, the account and
the AI routes. Validation is zod at each route; all SQL lives in `backend/repositories`. Figures both sides use
(norms, prices, states) live as JSON in `shared/`, and tests keep the browser and server calculators equal.

## Why not the alternatives

- **Next.js or serverless functions:** the AI holds a 4B-parameter model, embeddings and a reranker in memory, and
  can stream an answer for tens of seconds; short-lived functions would reload them on every cold start.
- **A rewrite in another framework:** no gain for a one-developer project whose routes are already tested.

## Consequences

- One server to run, monitor and back up (see [0005](0005-oracle-cloudflare-hosting.md)); it is a single point of
  failure, watched by UptimeRobot.
- The API documents itself: `/api/docs` is OpenAPI built from the same zod schemas the routes validate with, and a
  test fails when a route is missing from it.
