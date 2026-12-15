# 029 The crawl works for named users, tasks

Tests are node's (`pnpm test:node`), written before the code; each new rule was then taken out once on a copy and its test seen to fail.

- [x] **1 · The planner's picks.** `server/planner.test.mjs`: lists first, then pages to the user with the fewest co-buyers read, a shared page counted for both and asked once, asked counts as read, a new user's own lists whole; the users' half before the refreshes and the room left after; a user's page adds to that user alone; a failed list asked again, a gone one not; the server's defaults. `server/planner.mjs` (`userPicks`, `ownItem`, `SERVING`). *(AC-3, AC-4, AC-5, AC-7)*
- [x] **2 · The loop.** `server/planner-run.test.mjs`: users read every cycle before any answer; a name found once and again only at the rollover; stored pages counted; the listed fan inherits what the planner held, a named one does not; a removed user dropped; the status. `server/crawl-planner.test.mjs` runs the real queries in the planner's process (the name off a stored buyer list, the items off a stored deeper page). *(AC-1, AC-2)*
- [x] **3 · The operator's side.** `server/crawl.test.mjs`, `server/crawl-routes.test.mjs`: `setUser`'s refusals and cap, the two routes under the operator's key, the daily read taking in the planner's users. `ml/crawler/users.mjs`. *(AC-2, AC-6)*
- [x] **4 · Parity.** `node server/planner.parity.mjs` against `python3 -B ml/policies/ring1/parity.py`: the same 1,130 lines.
- [x] **5 · The levers, live.** 2026-12-03 22:15 UTC, `POST /crawl/policy`: depth share 0, frontier floor 0, refresh after 7 days, ring-1 arms 0. The next cycle queued 227 refreshes and no deeper page.
- [x] **6a · Deployed 2026-12-03 22:25 UTC** (the person's go). The first cycle's status: one user (the listed fan), 1,798 items, 57 unread buyer lists, 146,138 co-buyers read, none left; it queued the user's own two lists, 46 buyer lists and 49 refreshes. The planner at 1,556 MB, no restart, no trouble in 646 calls.
- [ ] **6b · The first named user.** Then: the status names one user with the planner's items; `users.mjs add minim`; within two cycles the status shows minim's fan id, items, lists and co-buyers; the queue's picks carry parent `U<fan>` in `planner/log.csv`.
- [ ] **7 · A week on.** Read the log: calls a user, the refresh's calls a day at the 7-day floor against the 14,000 bound, whether the depth sample is still wanted now that the round is over (the person's call).
- [x] **8 · Re-reads sooner, and a young album's list again (2026-12-15, the person's go).** `server/planner.mjs` (`refresh_min` a lever, `SERVING` 3 days and 2 purchases, `noteList`, `LIST_AGAIN`), `server/planner-run.mjs` (a state from before takes the dates off the stored lists, once). Tests seen red first; 14 mutations on a copy, each caught; parity the same 1,101 lines. *(AC-7, AC-8)*
- [x] **8b · Deployed 2026-12-15 12:55 EST** from 0b13e5d4 (`railway up`), then `POST /crawl/policy` with 3 and 2, since the stored levers still said 7. The cycle of 13:01 asked for 65 buyer lists again (47 and 18 for the two users who have any) and 66 refreshes, and no details; no trouble in 271 calls, the planner at 1,608 MB.
- [ ] **8c · A week on.** The share of the last 7 and 14 days' purchases held, beside 30% and 49%; then the replay: the ranker on only what was known at a cutoff (each purchase's first answer has its time) against all of it.

## Not done

- No reviewer persona was run.
- The refresh floor was reasoned from existing results, not replayed.
- A user's whole read that fails is not asked again by the planner (the daily read still takes their first pages); name them again to retry.
