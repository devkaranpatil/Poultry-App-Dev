# Different birds in different sheds: plan

Spec: `docs/superpowers/specs/2026-12-24-different-birds-per-shed-design.md`. Branch `mixed-birds`. Tests first for 1 to 4.

1. **Farm and actions:** `ShedGroup` in `src/types/farm.ts`, `src/lib/shedGroups.ts` (open, add, remove, same farm), the
   three actions, undo that ignores a switch, saved farms (`requestSchemas.js`).
2. **Server figures:** validate groups, `farm` totals, siting by all birds, AI facts.
3. **Risk** for several kinds; a one-kind farm gives the same numbers as before.
4. **Guide:** orders in `backend/services/orders.js`, words in three languages.
5. **Screens:** switcher, add and remove, money card, "Will it pay?", steps, saved farms, share, reports.
6. **3D:** the other sheds.
7. Browser test, docs, full checks, review, merge.
