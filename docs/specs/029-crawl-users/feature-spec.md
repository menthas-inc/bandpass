# 029 The crawl works for named users, feature spec

Status: built 2026-12-03 at the person's ask ("make the current crawl user aware (basically user=me) so we can mix crawling for multiple users ... it should mix users based on how much data they have, just be careful that users can share a lot of data already, that shouldn't punish older users"). Not reviewed by the personas: no new endpoint, no new caller of Bandcamp, nothing drawn. Deployed the same day (tasks). Builds on 024 (the planner on the server) and replaces its out-of-scope line "planning around several fans by any rule but the union of their pages".

## Why

- **The crawl had one implicit user.** The planner's "own" items were the person's, and ring 1 (the buyers of those items) was read for them alone. A second listed fan's items were only added to the same pile.
- **The handover dropped the levers.** The Mac's page held depth at 0 and the list refill at 0 (the person, 2026-11-20 and 11-23). The server started with none, so `run.py`'s defaults came back: read from the service on 2026-12-03, an hour's 2,555 answers were 1,845 release details, 627 deeper pages and 82 first pages, and since the handover 69,540 answers were stored that way.
- **What today's models read** (FINDINGS.md): a fan's newest purchases (W5, N6, N17: older pages add nothing to the walk or to the candidate model, which ties at the newest 100), the co-buyers of what a fan holds (the walk's first step; an album needs five buyers to have a vector of its own), and how recent the graph is (W5, W8). Release dates and tags are read by no model today: an album's age is its first sale (`ml/local/recs.py`), and new releases are the feed's (D14).

## What changes

- **AC-1 A user.** A user is a fan the crawl works for: every listed fan, and every fan the operator names. The one listed fan there is today keeps everything the planner held as its own. `node ml/crawler/users.mjs add minim` names one by Bandcamp username or fan id; `remove` takes one off; with no argument it prints each user's items, unread buyer lists, co-buyers read and co-buyers left. At most 25 named.
- **AC-2 Their own pages.** A name becomes a fan id off a buyer list already held (no new call to Bandcamp, no new endpoint); a name on no held list is reported as unknown and looked for again once a day, and the operator can give the id instead. A new user's collection and wishlist are read whole once, and daily after that by the listed fans' rule (024 AC-25). Pages of theirs stored before they were a user count from the start.
- **AC-3 Their buyer lists.** For each item a user holds, one buyer-list call, once, the least-held item first. Every user's unread lists come before any co-buyer's page: a list is cheap and is what says who the co-buyers are. A list whose job failed is asked again the next day; one that is gone is not.
- **AC-4 The mix.** Then first pages of co-buyers, one at a time, each to the user with the fewest co-buyers read, the fan most of that user's lists name first. What a user has is counted from what the archive holds, whoever asked for it and whenever: a page counts for every user whose lists name the fan. So a new user who shares most of an older user's taste starts nearly level and costs little, a page two users want is asked once, and nothing is charged to the user who was here first. Why least-first: more fans help less each doubling (W4), so the next page is worth most where there are fewest.
- **AC-5 Their share.** The users' picks take up to half of a cycle (`user_share`, a lever), before the refreshes, so a backlog of refreshes does not hold a new user up; whatever room is left after the refreshes and the other arms is theirs too. With no user wanting anything, nothing changes.
- **AC-6 The operator's routes.** `GET` and `POST /crawl/users`, the operator's key. A username is letters, digits, `-` and `_`. No log line carries a name or a fan id (024 AC-16); the planner's status, which the operator's routes show, does.
- **AC-7 The defaults are the server's own.** With no lever set, the planner runs: old depth 0, no buyer list to refill a frontier, the two ring-1 arms off (ring 1 is the users'), a first page read again after 3 days once 2 or more purchases are expected (`refresh_days`, `refresh_min`, both levers; 7 days and 4 until 2026-12-15, `run.py` 30 and 4). `run.py`'s defaults stay beside them for the parity check, which still passes with no user.

- **AC-8 A young album's list again (2026-12-15).** A user's buyer list read while its album was young is read again once the album is 30 days past its first sale, and once more at 90, before any co-buyer's page. The first sale is the oldest purchase on the list; a list nobody is on counts from its first read. Each is one call, never answered from the queue's store; a failed one is asked again the next day. Why: an album has 56 to 67% of its first 90 days' known buyers by day 30, and the list is what names a fan nobody has read.

## What stays

The endpoints, the rate, one call in flight, the worker, the stored form, the depth sample (1,000 picks a day, the person's of 2026-12-01), release details as the arm that fills what is left.

## Why a week for the refresh

The refresh rule asks for a page once 4 purchases are expected, but never sooner than `refresh_days`. At 30 days the fans who buy most (the top fifth make 62% of purchases, `lead/slope`) were read a month late, while the night counts sales over 7, 14 and 30 days and the candidate model is trained weekly. The floor only binds for fans who buy more than 4 in the period; the calls it adds are bounded by purchases over 4 (about 55,000 purchases a day over 423,510 fans, so under 14,000 calls a day against 50,000 to 65,000 made). Not replayed: whether fresher pages of known fans rank better than new fans (`lead/slope`, open since 2026-11-23).

## Why three days and two purchases (2026-12-15)

Read from release v36 (443,812 fans): about 70% of the last 7 days' purchases were not held, 51% of the last 14 days' and 31% of the last 30; of the albums first sold in the two weeks before 2026-12-01, half had been heard of by that day. Since 2026-12-07 the calls were 49% release details, which no ranker reads, 39% refreshes and 6% the depth sample. At 3 days and 2 purchases the estimate is 43% and 28% unseen over 7 and 14 days. By the planner's own rate the rule wants about 17,400 calls a day against about 16,900 made at a call every 5 s, and up to 28,800 at the 3 s the person set that same day. 82,000 pages were due on the first day: details stop until those are read, and then get what the refreshes leave. Not in the estimate: the 54% of fans with no purchase in the 90 days before their last read. Not replayed: whether the lists get better for it.

The way back: `POST /crawl/policy` with `{"refresh_days":7,"refresh_min":4}`.

## Out of scope

- A page for it on `/ops` or the Mac's dashboard (the command prints the status).
- Reading a buyer list past its first page, or again after its album's first 90 days.
- Resolving a username nobody we hold has bought beside.
- Weighting the refresh toward a user's co-buyers.
- Removing the ring-1 arms' code and the list refill (off by default, still levers).
