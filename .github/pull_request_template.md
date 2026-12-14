## What and why

<!-- What changes for a farmer, a bank officer or the people running the app, and why. -->

## How it was checked

<!-- Tests, a browser check (phone width too for UI), an eval run. Say what was not checked. -->

## Checklist

- [ ] `npm run lint`, `npm run typecheck` and `npm test` pass
- [ ] Hindi and Marathi strings added for any new English text (`src/i18n/messages.hi.ts`, `messages.mr.ts`)
- [ ] Assistant changes: eval run (`cd backend && npm run eval:assistant -- --provider=nvidia`), or the Assistant eval job passed
- [ ] New migration: applied to production by hand (dashboard SQL plus a `schema_migrations` row) before merging
- [ ] `docs/launch-readiness.md` / `docs/project-status.md` / `docs/next-steps.md` updated if this changes what is open
- [ ] No secrets, keys or `.env` contents in the diff
