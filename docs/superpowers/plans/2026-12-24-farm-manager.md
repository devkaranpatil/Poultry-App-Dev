# Plan: farm manager

Spec: `docs/superpowers/specs/2026-12-24-farm-manager-design.md`. Branch `farm-manager`.

1. **Data:** migration `20261224010000_farm_manager.sql`, repository `backend/repositories/manager.js`, export and
   delete of the account. Tests on PGlite.
2. **Rules:** `backend/services/manager.js`: ages, vaccination dates, stock left, alerts, and the two views (owner,
   worker). Pure, tested with fixed days.
3. **API:** `/api/manager/:farmId/...` for the owner (sign-in and ownership on every route), `/api/worker/...` for
   workers. Validators, OpenAPI. Tests: another farmer's farm, a used, expired or taken-back link, no money for workers.
4. **Today:** the place, the page, flock, day, vaccinations, stock, workers. en, hi, mr.
5. **Worker's phone:** `/join` and `/work`.
6. **3D:** marks over the sheds. Asha opens Today.
7. **Finish:** browser tests (desktop and small phone, three languages), privacy text, docs, all checks, review, merge.
   The migration is applied to production by Karan before `main` is pushed.
