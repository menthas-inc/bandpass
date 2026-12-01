# 022 The night's jobs, off the server, feature spec

Status: reviewed 2026-11-24 (project lead, security), the person's answers to four questions folded in. Gate passed 2026-11-24 with BP-3 amended as worded at the end (the person accepted it). Product-level; the how is in `impl-spec.md`. Builds on 006 (the archive, the night, the lists), 020 (the Like index) and 021 (the words in a list). The evidence for the providers is `ml/research/compute/reports/Recommender training compute plan.md`; which they are is the impl-spec's to record.

## Why

Everything the recommender does runs as one child process of the server that answers the phone and the laptop, once a day, in one fixed size.

- **Training and predicting are one job.** On Sundays the lists wait five hours for a training. Neither can be run, moved or retried without the other.
- **One size.** The server has one shape, and no graphics card exists there. What the research needs next cannot run beside the API.
- **The data is in one place.** The archive, the parsed parts, the releases and the models live on one volume that nothing else can mount.

This spec moves the jobs and gives them the data. It is a move at parity: the same models, the same lists, the same routes for every device. Research on new models, data formats and graphics cards starts after it, on top of it, and not on the Mac: many containers in the cloud, each with a hypothesis and resources of its own (the person, 2026-11-24). What this spec leaves ready for that is AC-26.

## Who

The operator. The listed fans notice nothing.

## What stays exactly as it is

| | Today, and after |
| --- | --- |
| Models | The walk and EASE candidates, the LightGBM ranker with its gate against the blend, the scenes, the Like index. Scoring, feature and training code is untouched; the files that change are the ones that fetch inputs and publish outputs, and the impl-spec names them |
| Cadence | The night starts at 09:00 UTC, once a day; training on Sundays |
| What a device asks | `GET /recs`, `GET /scenes`, `POST /like`, `GET /me` and the sync routes, with today's answers, tags and limits |
| The extension and the phone | No change, no release |
| The server's surface | No new route, and nothing pushes to it: it fetches. SEC-2 has nothing new to guard |
| The crawl and its upload | Mac to server, unchanged; the server's archive stays the first copy |
| The fans' own state | Heard, playlists, Not for me, listens, actions, tokens: on the server and nowhere else. A listed fan's **list and scene scores**, which are made from the public archive, pass through the bucket (BP-3, below) |
| The Mac's own night | The snapshot, unchanged |

**Four changes are deliberate, and no others:** a Sunday's model is first used by Monday's lists (the person's call, AC-20); a list, the scenes and the index reach the server a few minutes after they are made instead of at once (AC-19); a night reads whole thousands of answers, so up to the 999 newest wait a day (AC-3); and the Mac's release download retires, since research moves to cloud containers that read the releases where they are (the person, 2026-11-24; AC-26).

## Four slices, each shipping alone

| Slice | What | Criteria |
| --- | --- | --- |
| **A** | The archive copied to storage the jobs can read. | AC-1 to AC-7 |
| **B** | The jobs run off the server, in shadow; nothing reads what they make. | AC-8 to AC-16 |
| **C** | The server serves what they make, and stops building. | AC-17 to AC-27 |
| **D** | The old night leaves the server. | AC-28 to AC-30 |

A is worth having without the rest: a locked copy of the one thing that cannot be made again.

## A. The data where the jobs can read it

- **AC-1** Every answer the server has stored is also in the bucket, whole and as stored: its id, endpoint, key, params, times, status, outcome, requesters, priority, body and checksum, in files of a thousand ids (the build's own chunk, so whoever writes a file writes the same one), in a form today's build reads without a new reader. A file once written is never changed.
- **AC-2** A list in the bucket names each file with its id range, count, size and checksum, and the copy's roll-ups equal the server's and the Mac's ledger's. One command on the server and one on the Mac each print the bucket beside their own side and the same single figure, and name the first thousand that is not the same. (One command for all three would need a new route on the server.)
- **AC-3** The server writes each thousand of answers to the bucket once it is full, at least once a day and before a night. A night reads up to the last answer **in the bucket**, and records that id; it never waits for one.
- **AC-4** The backlog comes from the Mac's own copy, in the form it was uploaded in, each answer checked against the ledger's checksum first; one that does not match, or whose body the Mac no longer holds, stops the copy and is named by id. It is resumable. Until it is done and checked, the Mac's own removal command (006 AC-34) refuses to run.
- **AC-5** Before an answer is written to the bucket its text passes the guard as it stands that day: nothing the upload would strip now may be in it; one hit stops that file and names the id. (The text passed the guard of its own day already, so this catches only a guard that has grown since. A field found after the lock is on leaves by the owner lifting it.) A written file cannot be changed or removed for 90 days by any credential the server, a job or the Mac holds. The account's owner can lift the lock, which is also how an answer that should never have been there is taken out; the steps are in the impl-spec. (A second provider was offered and declined, the person's call.)
- **AC-6** A bucket that does not answer, or answers wrongly, costs nothing else: uploads from the Mac, every device route and the server's own night carry on, and the copy resumes where it stopped. The bucket is reached over https at one configured host, no redirect is followed, and answers are size-capped. The nights page shows the last id copied, and says so when the copy is more than a day old.
- **AC-7** Before slice B, a restore from the bucket into an empty folder has been done once, with a read-only credential, and its roll-up checksum matched.

## B. The jobs, off the server, in shadow

- **AC-8** Two jobs: **the night** (release, lists, scenes, Like index, in today's order, as one run) and **the training**. Each is a container whose CPU and memory are declared in one file; the operator can run either by hand, once, at another size, without editing that file. The night's memory is declared with room over the measured growth (14.7 GB at 280,000 fans, about 16 MB per 1,000 fans more).
- **AC-9** Each has its own schedule. Turning off, failing or running one by hand leaves the other as it was.
- **AC-10** A run's inputs are: the last id in the bucket; the listed fans at that moment, first listed first, as ids; the previous release (the growth check runs against it, as today); the current model with its report; and what a night leaves for the next (the parsed parts with their sealed list, the scenes' carried settings). The first run is seeded from the server's volume. A fan added to or removed from the list counts from the next night, as today.
- **AC-11** Code and package versions are the ones the server's image pins; one test fails when they drift, until slice D removes the server's.
- **AC-12 Parity.** Given the same last id, listed fans, previous state and model:
  - every release table has the same rows and values;
  - every list has the same albums in the same order with the same words; scores within the tolerance below, and two albums may swap only when their scores differ by less than it;
  - every fan's scene scores agree within the tolerance;
  - the Like index holds the same entities, purchases, titles and folds;
  - a training on the same release picks the same test window and fans, and its recall@100 is within 0.15 points. Two trainings' lists are not compared.

  The fields that name a time, a build or a machine are left out of the comparison and listed in the impl-spec. **The tolerance** is measured first: the server's own night is run twice on one input, and a difference no larger than the server's from itself counts as equal.
- **AC-13** Each shadow night ends with a comparison that reports every line of AC-12 as equal or different, with counts and ids only. The server's night and the shadow read the same last id, and start from the same carried state and model: in the shadow the server's, shipped with the ask, so the two never drift apart. On a Sunday the lists are compared by a predict run again with the model the server's predict used; the release, scenes, index and training are compared as on any day.
- **AC-14** A failed step ends the run: later steps do not run. What an earlier step published stands, so a failing index costs neither the lists nor the scenes, as today.
- **AC-15** A run that is interrupted and started again ends with the result of one that was not. A run past six hours, or killed for memory, is ended and reported as such, and publishes nothing further.
- **AC-16** What a run is given: read on the archive copy, read and write on the jobs' own bucket, the listed fans' ids as a file the server wrote. It holds no upload key, no token, nothing of the server's, and it cannot change or remove an archived answer. No credential is in the repo, the image, the job file or a log (SEC-1), and the impl-spec has one line per credential: where it lives, what it opens, how it is replaced.

## C. The server serves what they make

- **AC-17** Three kinds are published separately as each is ready, each whole: the lists, the scenes, the index. A kind is taken only when all of this holds, and otherwise the server keeps what it has and the nights page says why:
  - it belongs to a run **the server itself asked for**, names the last id the server asked it to read, and is not older than the one in service;
  - every file's name matches a fixed pattern for its kind; a separator where none belongs, `..`, an absolute path or a link refuses the kind whole;
  - every file's size is within its cap, the volume has room, and every checksum matches;
  - it is usable: a list parses and has items for every fan the run was given, or the run names that fan as not scored; scene files parse; the index opens read-only, answers a known seed, and holds at least nine tenths of the entities of the one in service.
- **AC-18** A kind is written to a new folder and swapped by one rename; nothing is ever written outside that folder. Devices get today's answers: same routes, bodies, tags and 304s, and a list's date is the time it was built.
- **AC-19** A kind is in service within ten minutes of its being made. On a night without training the lists are in service no later than fifteen minutes after today's time for them (about 09:56 UTC on 2026-11-24), the index by 11:05.
- **AC-20** Sundays: the lists come out at the usual hour with the current model. The training starts from that day's release; the model it makes is first used by Monday's night.
- **AC-21** A training replaces the current model and its report as one pair, and only when it ran to its end and wrote both. The gate decides, as today, whether that pair serves the model or the blend. A run resolves the current pair once, at its start, and records which it used. With no model at all, the lists are the blend's, as the code does today; the operator runs the training by hand.
- **AC-22** A fan removed on the server (`delete-fan`) loses their lists and scenes at once, as today: the server serves and keeps files for listed fans only, so their files go from every kept folder at once, none is put back by a later run or by AC-23, and they leave the bucket's runs within a day. A run started before the removal may still have scored them; nothing of it for that fan is served. The release and the index are the archive's and are not touched, as 006 says.
- **AC-23** The operator can put the previous lists, scenes or index back with one command, from the server's own disk. Nothing outside the server can.
- **AC-24** The nights page reads as it does today with its history unbroken: steps with times, peak memory and outcome, a run under way, sizes, recall, the lists. The run supplies its steps, times, memory, sizes of what it holds, the release's counts and the accuracy; the server supplies its own sizes and keeps the history. Training is its own run on the page. `GET /crawl/status` still lists each run's last start, outcome and duration.
- **AC-25** A night that has not succeeded for 26 hours is said on the page; the server decides that by itself.
- **AC-26** Every release is kept whole in a private bucket of its own, its manifest written last and its checksums in it, unchanged once written: the two newest, and every Sunday's until the operator removes it, so an experiment can name the release it read. A research container reads them with a credential that opens that bucket alone and only to read: not the archive, not a fan's list, not the model in service. The Mac's download (006 AC-35) retires: its route says the release has moved while the server serves the jobs' work, and the route and the command leave in slice D.
- **AC-27** The server's volume holds, per kind, the one in service and the one before. Everything the old night made stays until slice D.

## D. The old night goes

- **AC-28** The person switches slice C on after seven nights in a row, one a Sunday, reported no difference (AC-13). *Amended 2026-12-01, the person: switched on five equal nights in a row (11-27 to 12-01, the Sunday 11-29 and its training among them).*
- **AC-29** *Waived 2026-12-01, the person: slice D the same day as the switch, so there is no own night to bring back; `BANDPASS_JOBS` off now means nothing is asked or taken, and `back <kind>` still puts the one before in service.* For four weeks after it, one setting, read when the server starts, brings the server's own night back from the next night, with the parsed parts and the last two releases it needs still on the volume. The two nights never write the same files: with the setting on, nothing is fetched.
- **AC-30** *The image's half done 2026-12-01 at the person's word (D2); the volume's waits for D3.* After those four weeks, at the person's word: the server's image loses Python and its packages, and the volume loses the parts and releases it no longer uses. The archive is not touched.

## Operator, money, logs

- **AC-31** Each provider has a spending limit set before its first run. A month's real bill is written into the impl-spec against the plan's estimate.
- **AC-32** What a job prints goes to a file of its run, kept 30 days. A provider's log gets the run, the step's name, its time and its exit code. A failure reaches it as the step and the error's class, never its message, and a test fails when a title would reach either (BP-6).
- **AC-33** What is at rest is checked over time, not only when it moves (the person, 2026-11-25). Each file of the archive's copy is read back soon after it is written and again within every thirty days: the file against its list, every answer in it against its own checksum, and the server's own answers of the same ids against theirs and the file's. Once a day the Mac holds its ledger against what the server has read of its own. What is wrong is said on the nights page and the crawl page, by file and id, until it is right; nothing is changed or removed by a check.

## Switched off

Nothing here draws on a Bandcamp page. The operator's switch is AC-29's setting. With the providers unreachable the server serves what it has; a device says how old its list is (006 AC-24), and the nights page says the rest.

## Out of scope

- Any new model, feature, training data or evaluation beyond deploying what is committed (the moved recall test among it); a graphics card; splitting the night into more containers; sizes per step.
- Rewriting the build (DuckDB, larger than memory), `.npy` training sets.
- The Mac uploading to the bucket in place of the server; removing answers from the server's archive or the Mac.
- Moving the fans' state, the API or Like this off the server.
- The Mac's planner and snapshot. The fan graph page stays on the last release on the Mac (v18); moving it is a later choice.
- Running research: experiments, their tracking, sizes and budgets. The Mac keeps the releases and research files it has.

## The person's answers, 2026-11-24

1. **BP-3**: amended, below.
2. **A second copy elsewhere**: no. 006 AC-7's "and nowhere else" becomes "and one private copy in the bucket (022)".
3. **Sundays**: the new model on Monday.
4. **The shadow**: seven equal nights, a Sunday among them.

## What the reviews changed, and what they did not

Changed: five containers became two; the publish is per kind (one pointer for everything would have held the lists back an hour and let a failing index withhold them); the server names each run, which closes replay and downgrade without signatures; file names, sizes and usability are checked before a swap; the Sunday comparison pins the model; the tolerance is measured against the server itself; carried state is listed and seeded; the bucket form has to be one today's build reads; the memory and the kill are stated; per-fan files in runs are removed by the server; the guard runs again before a file is locked; "any id range" and the second provider went.

Not changed: the archive is sealed from the server daily and the backlog from the Mac (a direct upload from the Mac is a later spec); the release and the index are not re-cut when a fan is removed (006's rule).

## Principles this spec amends

**BP-3.** Today: "The research crawl's copy of public fan pages is held there as an operator-only archive, with stream URLs and private items removed before it leaves the Mac, and is never served from one fan to another." Proposed: *"The research crawl's copy of public fan pages, and what is computed from it (the parsed tables, the releases, the models, the Like index, each listed fan's own list and scene scores), is held on our server, and as an operator-only copy in private storage and on job runners that keep it only for a run or as a cache the operator can delete. Stream URLs and private items are removed before anything leaves the Mac, and nothing of it is served from one fan to another."* The session half is untouched, and the person's own marks, plays, lists by id, settings and sync state stay on the server.

The wording is in `docs/constitution/principles.md` since 2026-11-24, and 006 AC-7 carries its amendment.

## Gate, 2026-11-24

| Principle | | Evidence |
| --- | --- | --- |
| DEV-1 | compliant | Two jobs, today's script, no orchestrator, no new route; the reviews' cuts are above |
| DEV-2 | compliant | 006 AC-7 amended in the same change; the two deliberate changes are named |
| DEV-3 (SHOULD) | **flag, justified** | A job runner new to the project. Chosen after the comparison in `ml/research/compute/`; every job stays a plain container, so leaving is days (impl-spec, Reuse and skips) |
| QUAL-1, QUAL-3 | compliant | Every task names its failing test; AC-7, AC-28 and AC-31 are operator checks with a written result |
| QUAL-4 (SHOULD) | **flag, justified** | Nothing on bandcamp.com or on a device changes. The only screen is the operator's nights page, checked live at each slice |
| SEC-1 | compliant | AC-16, AC-17: no credential in source; names, sizes and checksums checked before anything is written; the index opens read-only |
| SEC-2 | compliant | No new route and no push (What stays); a run is taken only when the server named it |
| DATA-1 | compliant | Shapes in the impl-spec before code |
| BP-1, BP-2, BP-4, BP-5, BP-8, BP-9 | not applicable | No page, selector, Bandcamp call, manifest line or extension code |
| BP-3 | compliant, as amended | Session untouched; state.db, tokens and the upload key never leave (AC-16); the guard runs again before a file is locked (AC-5) |
| BP-6 | compliant | AC-32, with a test |
| BP-7 (SHOULD) | compliant | Providers down: the server serves what it has, devices as today |

Background work: no Bandcamp request is made or moved.

GATE: PASS
