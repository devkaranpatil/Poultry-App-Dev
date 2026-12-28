# Farm manager

**Date:** 2026-12-24. **Decided by:** Claude, on Karan's instruction to decide without him. Karan's own decisions
(2026-12-22) are kept: daily entries, a vaccination calendar, stock, alerts on the 3D farm, and workers who join by a
one-time link and never receive money figures.

## 1. What it is for

The planner ends when the farm is built. The manager is for every day after that: what must be done today, what
happened, and what needs attention. One new place, **Today**, beside Farm, Will it pay?, Loan and Report.

It is for a farm saved in the account. On the demo and the guest farm the place says so and offers an account.

## 2. A flock

The farmer records the day the chicks came: which bird (one the farm keeps), which shed (when there are several), how
many and when. Everything else hangs on that flock: its age, its days, its vaccinations. One flock at a time in a
shed: the running one is closed when the birds are sold. Since 2026-12-28 a flock belongs to its house by the house's id,
and its shed number counts within that house.

## 3. A day

Per flock and day: birds that died, feed in kg, eggs (birds kept for eggs only) and a note. Saving the same day again corrects it.
Today and the seven days before can be written. Deaths can never add up to more than the birds that came.

## 4. Vaccinations

From the schedules already in `shared/poultry-norms.json` (TNAU, with the source shown), as dates of this flock. One
tap marks one as done, with who and when; it can be taken back. The norms' note stays on the screen: a veterinarian
sets the final schedule. Desi birds have no sourced schedule: the screen says to ask a veterinarian.

## 5. Stock

Feed, and anything else the farmer names (vaccine, litter, medicine), each with a unit and a "tell me at" level.
Changes are written as moves (received, used, counted), never as a new total. Feed written in a day is taken off the
feed stock by itself, from the day the stock was started.

## 6. What needs attention

Worked out by the server on each request, never stored:

| Alert | Rule |
|---|---|
| Vaccination due, or late | today is inside its days, or up to 14 days past them and not done |
| Nothing written yesterday | the flock is running and yesterday has no entry |
| More deaths than planned | all deaths are above the planned share for a whole batch (the farm's own assumption) |
| Many deaths today | the last written day has at least 3 deaths and more than 5 times the plan's daily share. No official number was found, so it is marked "verify" and says to call a veterinarian |
| Stock low | at or under the farmer's own level |
| Feed ends soon | less than 3 days at the average of the last 3 written days |
| Ready to sell | a meat flock has reached the planned rearing days |

On the 3D farm each alert is a red or amber mark over the shed of its bird; it opens Today.

## 7. Workers

The farmer writes a name and gets a link, once. It works one time and for 7 days. The phone that opens it is joined and
keeps its own key; no account, email or password. The database keeps only hashes of the link and the key. The farmer
sees who joined and when they were last there, and can take anyone off at once.

A worker sees: the farm's name, its flocks, today's work, stock amounts. They can write a day, mark a vaccination,
and write a stock move. **No rupee figure, price, loan or plan ever leaves the server on a worker's request**; the
answer is built from a fixed list of fields and a test looks for anything else. They cannot see other workers, the
owner's name or contact, or start and close flocks.

## 8. Data

Five new tables, RLS on, no client role has access, all removed with the farm: `farm_flocks`, `flock_days`,
`flock_vaccinations`, `farm_stock` with `farm_stock_moves`, `farm_workers`. Included in "Download my data".

Days are days in India (Asia/Kolkata), by the server's clock.

## 9. Not in this work

Daily entries by voice, work without a connection, photos, wages, sales and money (the batch log keeps those), push
messages, and several feeds. Asha opens Today when asked.
