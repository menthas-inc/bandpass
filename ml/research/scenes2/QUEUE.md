# Scenes round queue

What is next, in order. Done lines move to `LOG.md`. The phases and gates are in `PLAN.md`.

## Waiting on the person

Nothing. S1 (where the review page lives) is answered: the local development build for now, `/ops` later.

## Next

| # | Task | Starts with (the test first) | Cost |
| --- | --- | --- | --- |
| 4 | `scenes2/data.py` on Modal: albums, co-purchase (now and 30 days earlier), `near-a`, `near-b`, the two fan samples, the person apart, with a manifest; each piece written when done, a restart starts from what is there. | A tiny release built twice gives the same manifest; a piece removed is the only one rebuilt. | Code; then about an hour of CPU once both models exist (after the night of 2026-12-06) |
| 5 | `scenes2/halving.py` and the Modal app: map over arms, read the results, keep the top quarter, read spend before each round and stop at its line. | Fake results: the top quarter is kept, an arm that broke a kill rule is out whatever its lift, a round over its line does not start. | Code |
| 6 | Review sets in the extension's development build (S1): a set is a JSON file I write on the Mac, served by a small local server; the build lists its items with our player, takes keyboard answers and posts them back to the same server, which appends them to the set's answers file. `/ops` later. | The server: a set is served, an answer is appended as given, a half-done set resumes where it stopped; the page's list renders a set fixture. Then a live look with the person. | Code; parallel to 4 and 5 |
| 7 | Round A: 30 arms, first fan sample. | The first arm's result read back whole before the rest are launched. | CPU, part of the round's $10 to $15 |
| 8 | Round B: the top 7, second sample, cut grid, stability. | | CPU |
| 9 | Round C: the person's eye on the top 3 (legs gate). | | About 15 minutes of the person's time |
