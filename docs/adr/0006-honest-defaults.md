# 0006: Honest defaults: show sources, mark unverified figures, show a loss as a loss

Status: accepted (2026-10)

## Context

Farmers and bank officers will use the figures to decide on a loan of several lakh rupees. A planner that flatters
the project does harm.

## Decision

- Every norm and price in `shared/poultry-norms.json` carries its source and a `verified` flag; unverified rates are
  shown as "verify".
- The defaults are not tuned to make the example farm profitable. At today's default prices the default 14 x 7 m
  Maharashtra shed loses money, and the app says so.
- Schemes come only from the scheme check, each with the reason it applies or not. When none applies, the screens say
  so.
- The advisor answers only from the cited sources and the farm's own figures, and flags any figure found in neither.
  What-if questions are worked out by the calculator, not guessed by the model.
- The Hindi and Marathi wording is marked as awaiting native review.

## Consequences

- Some first impressions are worse (a loss on the example farm), in exchange for trust.
- Every new figure needs a source before it ships.
