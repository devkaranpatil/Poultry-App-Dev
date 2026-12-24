# Farm screen, plan 7: remove the old screens

Spec: `docs/superpowers/specs/2026-12-23-farm-screen-and-asha-design.md`, step 5. Approved 2026-12-24 under Karan's
instruction to decide without asking.

1. Follow the imports from `src/main.tsx`; everything not reached is a candidate. `rayTree.worker.ts` is loaded by its
   address, so it stays.
2. Read each candidate, then delete the old farm screen, home page, support and legal pages, and what only they used.
3. Trim files that stay: `ViewportTools` keeps the shortcut list, `EnvironmentPicker` becomes `LandscapeChoices`,
   `SectionPage` becomes `SectionFigures`; the axis gizmo goes.
4. Tests of removed screens go. Tests of rules that still hold move to the live screens (feedback form, opening a saved
   farm, section figures).
5. Lint's allow-list, coverage list, docs. Lint, typecheck, unit tests, build, browser suite.

**Kept:** `/api/farm/bargain` (the home page and the farm options have no undo, so they offer a change first), the
unused primitives in `src/components/ui`, their npm packages, and the old photos in `public/images`.
