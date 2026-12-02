# 024 The crawl, off the Mac, feature spec

Status: reviewed 2026-12-02 (project lead, host page, security), the person's answers to four questions folded in (Decisions, at the end). Gate passed 2026-12-02 with BP-3 amended as worded at the end (the person accepted it, and chose to keep private items). Product-level; the how is in `impl-spec.md`. Builds on 006 (the server, the archive, the upload), 022 (the bucket's copy, the standing check, the jobs). The shape is the person's, 2026-12-02: the server coordinates, a rented box only works.

## Why

The research crawl runs only while one laptop is open, awake and online.

- **Three things on the Mac have to be up at once:** the crawl service (the queue, the rate, the store), a Chrome profile with a bandcamp.com tab, and the planner that decides what to ask next. Close the lid and all three stop.
- **The calls already leave from somewhere else.** Chrome on the Mac goes out through a tunnel to the person's Whatbox slot, so Bandcamp sees that address today. Only the browser itself is on the laptop.
- **The answers already live somewhere else.** Every stored answer is uploaded to the server, sealed to the bucket and read from there by the night. The queue wants an old answer's key, date and next cursor, not the Mac's 8.6 GB copy.

This spec moves the three running things. It is a move at parity: the same endpoints, the same rate rules, the same planner's rules, the same stored form. It makes nothing faster and adds no second address.

## Who

The operator. The listed fans notice nothing, except that their daily read no longer depends on a laptop.

## What stays exactly as it is

| | Today, and after |
| --- | --- |
| What is asked of Bandcamp | The nine public endpoints the queue names (`ml/crawler/queue.mjs` `ENDPOINTS`), with today's params, page sizes and no login |
| Who makes the call | A real Chrome, from a page on `https://bandcamp.com/`, same-origin. Nothing that is not a browser calls Bandcamp, and the server never does (006 AC-1) |
| The address Bandcamp sees | The Whatbox slot's |
| The rate | One call at a time. One call a second to start, 15% faster after 15 quiet minutes, a 30-minute pause and a halving on trouble, never past 80% of a rate that failed |
| On a challenge page or a 429 | The crawl pauses. Nothing retries around it, changes how the browser describes itself, or solves anything |
| What is stored | An answer trimmed and stripped as today, under the next id, with its checksum; the seal, the standing check and the night read it without a change, in the sealed files' own columns |
| The planner | `ring1`'s rules as they are: its arms, levers, shares and log columns. Its language and its home change (AC-21) |
| The Mac's `crawl.db` | Kept, whole, never moved and never written again. Removing uploaded bodies stays the person's own command, not before 2026-12-18 (006 AC-34) |
| The extension and the phone | No release. The store build is untouched; the development build loses its fetcher (AC-29) |

**Six changes are deliberate, and no others:**

1. **A new answer has one copy until it is sealed.** Today it is on the Mac and on the server before the bucket has it. After, it is on the server's volume alone until its thousand is sealed (within a day, 022 AC-3). An answer lost in that window can be asked for again.
2. **The Mac's ledger stops at the handover.** The daily comparison of the Mac's ledger with the server (022 AC-33) covers answers up to the handover id and is frozen there; later answers are checked server against bucket only.
3. **A machine that is not the person's holds a credential of ours,** and the jobs it is handed name fan ids, the listed fans' among them and not told apart. What that key opens is AC-10; what a stolen one can do, and the remedy, is AC-12.
4. **An answer's requesters are the job that fetched it.** Today a job that reuses an answer in the minutes before its upload is added to the list; stored at the fetch, it cannot be. The dataset build reads the first requester, which is the same job as today.
5. **The planner's own items grow from the listed fans' public pages only** (AC-23). The person's export file, made by hand, is no longer read; what the planner already holds from it stays.
6. **Private and hidden items are kept** (the person, 2026-12-02), reversing 006 AC-3: an item a fan's public page flags private or hidden is stored with its flag, by the new path, from the handover on. The Mac's upload strips them to its last answer: the checksums of what it sent are worked out again from the Mac's copy, and must come out the same. Nothing is filled in backwards: answers already on the server stay as they were stripped. The dataset build still leaves a flagged item out of what it makes (`ml/dataset/build.py`); using them in a model is the research's change, not this spec's. Nothing of the archive is served from one fan to another, as before; whatever shows one fan's purchases to anyone must leave out a flagged item.

## What this replaces in earlier specs

006 AC-3 (the strip "before it leaves the Mac": now on the worker, and no longer of private and hidden items), 006 AC-4 and AC-6 (the upload's checksum and report: frozen at the handover id), 006 AC-21 (the listed fans' read: asked by the server, not the Mac), 022 AC-33 (the Mac's side of the standing check: frozen). 006 AC-1 and AC-5 stand: the server never calls Bandcamp, and no route changes or removes an answer.

## Slices, each shipping alone

| Slice | What | Criteria |
| --- | --- | --- |
| **0** | The worker, proven: it serves the Mac's own queue from Whatbox. Nothing on the server is built before it passes. | AC-1 to AC-5 |
| **A** | The server can hold the queue and run the planner. Built, tested and measured; switched off. | AC-6 to AC-18 |
| **B** | The handover: the Mac stops; the server's queue, the planner and the listed fans' read start, together. | AC-19 to AC-26 |
| **C** | What is left on the Mac: the operator's page. The extension's fetcher goes. | AC-27 to AC-30 |

Slice 0 is worth having alone: with the Mac's service up, the crawl no longer needs the Mac's Chrome.

## 0. The worker, proven

One page load from Chrome in a container on Whatbox was served on 2026-12-02 (status 200, no challenge). That is not the crawl.

- **AC-1 The worker.** A small program beside a real Chrome on Whatbox, with one page open on `https://bandcamp.com/`, never logged in. It asks a queue for the next job, has the page make that one call, same-origin, strips the answer (AC-11) and hands it in. It makes a call only in answer to a job it was just handed, one at a time: never from its own timer, a retry, a stored job or its own clock (the job carries the time its first cursor is made from). With no answer from the queue, or an error, it makes no call. It gives up a call before the job's lease ends and never hands in a job it gave up.
- **AC-2 It is what it is.** Chrome runs with the automation library's own defaults and a launch list named in the impl-spec, and a test asserts the options passed are exactly that list. No changed user agent or header, no flag or patch that hides automation, no stealth add-on, no fingerprint, locale or time-zone patch, no proxy or change of address, no challenge solver, and no retry, reload or second attempt after a challenge or a 429. If Bandcamp sees a headless user agent, that is what it sees. No cookie is imported and no credential of anyone's is entered; the one logged-out profile is kept across restarts, as the Mac's research profile is today, and can be deleted at any time.
- **AC-3 One mapping.** Which request an endpoint name becomes is the host adapter's word (`src/host/research.ts`), the one the extension's fetcher used; the worker holds no Bandcamp path of its own (BP-4). One fixture of the nine names and their requests is asserted by the adapter's test and by the worker's, and a test fails when the queue's endpoint names and the adapter's differ.
- **AC-4 The trial is the crawl.** With the Mac's own fetcher switched off, the worker serves the Mac's crawl service (reached through a tunnel the Mac opens), so every call is a job the planner wanted, under the live rate, and every answer is kept. It runs until the two endpoints the planner asks for today (a fan's collection page and a release's details: 17,111 and 15,035 of the last 32,147 answers) have 500 answers each, each of the other seven has the answers of 20 jobs added by hand through the queue, and at least 6 hours have passed, across at least three restarts of the worker. Before it starts, the Mac's figures are printed: per endpoint, the share of each outcome in its last thousand calls.
- **AC-5 Passing.** No call is a challenge or a 429; for the two endpoints with 500 answers the share of `ok` is within five points of the Mac's, the other seven are reported; the browser ran inside its own sandbox; and the worker's peak memory and CPU share are recorded. On a challenge or a 429 the rate pauses as always, the worker is stopped, the Mac's fetcher goes back on, and this spec is closed as not possible on this host with the run's table as the reason. A browser that only runs with its sandbox off also stops the spec here, until the person decides on the alternative in the impl-spec (the browser alone in a container that holds no key).

## A. The server holds the queue

- **AC-6 The queue behaves as today.** Priority then age; a fresh answer for the same key completes a job without a call and pages on from it; pages follow the answer's own cursor; a job handed out is leased for a minute and tried three times; an unknown endpoint or param is refused. The queue's existing tests pass against the server's queue, except the rotation between several fetchers, which goes (AC-7).
- **AC-7 One call in flight.** The server hands out no job while one is out, whoever asks. A second worker asking is told to wait. The spec runs one worker.
- **AC-8 Old answers count.** Every answer already in the archive is known to the queue by key, date and next cursor, so nothing fetched before the handover is fetched again while it is fresh. The cursor is worked out from the stored answer; the stored and sealed columns do not change.
- **AC-9 The rate behaves as today.** Its state is carried from the Mac at the handover, with a pause and the time since the last call carried as lengths and set against the server's clock. Trouble is judged on the server, from the status and the text that arrived, never from a label the worker sends. An answer that arrives late, for a job no longer out, is still counted: a 429 or a challenge pauses the crawl whatever job it came from.
- **AC-10 Two credentials, each opening its own routes.**
  - *The worker's key:* ask for the next job, hand in one answer for the job it holds. Nothing else: it cannot add a job, read an answer or the queue, change the rate, or reach any fan's route.
  - *The operator's key* (today's upload key): add jobs, read the queue and its answers, the levers and the rate. It does not open the worker's two routes.
  A wrong key is slowed and then refused as today. Each key is replaced without the other; the worker waits while its key is swapped. On the worker the key is read from a file only its user can read, never from a command line, the repository or a log; the worker talks to one https origin and follows no redirect.
- **AC-11 The strip.** Stream addresses and what an answer says about a viewer are removed on the worker before an answer is sent, by the one list of them the upload uses today. The server does not repair: an answer in which any of it is left is refused and named by job, and the crawl pauses for a person to look.
- **AC-12 An answer is the server's record, not the worker's.** A handout carries a one-time lease; an answer without the matching lease is not stored and uses no id. Of an answer the worker supplies the status, the time taken and the text; the endpoint, the key and the params are the leased job's, the time is the server's clock, and the outcome, the trim and the checksum are the server's own. Each stored answer's job and the key it came in under are recorded beside the archive, outside the sealed columns. **What this does not stop:** a stolen worker's key can hand in a made-up answer to a job it is handed, and a stored answer cannot be removed. The remedy is to replace the key and name the ids taken in under the old one from that record; making the night skip a named span is not built here (the person's call; see the reviews, below).
- **AC-13 One id sequence.** A stored answer gets the id after the highest stored. An id is never reused and never changed. Once the queue is on, the upload route refuses any answer with an id above the handover id, whatever key asks.
- **AC-14 The stored form is today's.** An answer fetched logged out and stored by the new path is, column for column, what the same answer is when stored on the Mac and uploaded, except the requesters (change 4). A second test stores a page holding an item flagged private and finds it kept, flag and all, by both paths. A test does both and compares.
- **AC-15 A device's request never waits on the crawl.** An answer over a size limit, named in the impl-spec from the largest stored, is refused before it is read whole. Taking in one answer of that size holds the server for less than 50 ms, by a test. The crawl stops handing out jobs while the volume has less free than a named amount, and every fan's route keeps answering.
- **AC-16 Logs.** No log line on the worker or the server carries a job's params, a fan id, an address or any of an answer's text: endpoint names, statuses, times, counts and outcomes only (BP-6).
- **AC-17 Off.** With the queue switched off (one setting), a worker is told to wait, nothing is handed out and no answer is taken, and every other route answers as before. That is how slice A ships.
- **AC-18 The planner, measured before anything depends on it.** The planner in the server's language is given the Mac's real state and makes, over at least three cycles on the same answers, the same picks in the same order with the same logged rewards as the old one. Its memory with that state is measured, and its limit is named from the measurement (the old one holds 1.46 GiB). It runs as a process of its own that the server starts: over its limit it is restarted alone, and while it is down or planning, a fan's list is served as fast as before (the 99th percentile of `GET /recs` during a planning cycle within 20% of without). If it cannot be made to fit beside the server, slice B does not start and the person chooses its home again.

## B. The handover

- **AC-19 One writer of ids at any moment.** The handover is one command, in this order: the Mac's service stops handing out jobs for good; its last answer is uploaded and confirmed by checksum; the Mac, the ledger and the server agree on one last id (the 006 report); only then does the server's queue switch on. The server refuses to switch on while its highest id is not the id the command names.
- **AC-20 The Mac cannot start again as a writer.** After the handover the Mac's crawl service refuses to hand out a job or store an answer, and says why.
- **AC-21 The planner starts on the server from the state it had on the Mac,** converted once and checked: the counts of what it holds are printed on both sides and agree. The old planner stays in the repository, unchanged and not run, because the research's replays build on it; the new one writes the same log columns, and its log is where the research can read it.
- **AC-22 Its state has a second copy.** Once a day the planner's state and log go to the private storage, and a start with no state restores the newest copy.
- **AC-23 Whose items it plans around.** The planner starts with the items it holds as the person's (from their export and their own pages so far). From the handover on, a listed fan's collection and wishlist pages add to them as they are read, and nothing else does: no export file travels. With one listed fan that is what happens today between two exports.
- **AC-24 What was waiting on the Mac is not lost and not doubled.** Jobs still queued on the Mac are dropped. The planner asks again for what it still wants; other requesters' waiting jobs are listed by the command, as counts by requester and kind, for the person to add again or let go.
- **AC-25 The listed fans' daily read** (006 AC-21) is asked by the server itself, by the same rule: the first page of each list a day, deeper pages only when a first page reaches past the one before, at most 25 fans.
- **AC-26 The worker stays up, stays small, and its absence shows.** It starts again by itself after a crash or a reboot of the host, within ten minutes. It runs under a memory limit and a CPU limit named from the trial's figures (Whatbox's rule: a customer's software must not burden the shared server); the container is ended at the limit and started again. The operator's page says when no worker has asked for ten minutes and since when, how many times the worker started today, and how many jobs failed for want of an answer in the last hour. Nothing else happens: the queue waits, and a waiting job gains no priority.

## C. What is left on the Mac

- **AC-27 The operator's page shows the same things,** served on the Mac as today, which asks the server with the operator's key as the nights page does: whether a worker is connected, the rate and its events, the queue by kind and requester, the health of the last fifteen minutes, the planner's status and levers. The buttons work: faster, slower, pause, resume, the levers. A key never reaches a page.
- **AC-28 Nothing opens `crawl.db` for writing.** After the handover no process of ours writes to it; a test of the Mac's service proves the refusal, and the file's checksum is recorded at the handover.
- **AC-29 The development extension loses its research fetcher:** the content-script fetcher, its relay in the worker and its switch on the options page are removed, with their tests. The adapter's mapping and its test stay (AC-3). The store build holds nothing of the fetcher before or after (its files differ only by where one shared helper lands in the bundle).
- **AC-30 The Mac's uploader and its daily agreement stop cleanly:** the uploader reports nothing waiting and stops; the agreement shows its last figure and the handover id it is frozen at.

## Switching it off, and going back

- **Pause:** the operator's page, as today.
- **Off:** the server's one setting (AC-17). The worker waits; the server is otherwise as before.
- **The worker gone:** stop its container. The queue waits.
- **Whatbox gone or refused:** the worker program beside any real Chrome, with the worker's key, is the worker; the Mac can run it.
- **Before the handover** everything is as today: slice 0 ends by switching the Mac's fetcher back on, slice A is off.
- **After the handover** there is no way back to the Mac as the holder of the queue; the way back is the Mac as the worker.

## Out of scope

- A second address, a second worker at once, or anything that makes the crawl faster.
- A logged-in crawl.
- Filling in the private and hidden items of answers stored before this (the Mac's copy still holds them until its bodies are removed).
- Removing bodies from the Mac (006 AC-34, the person's own command).
- New endpoints, a new planner, new levers, planning around several fans by any rule but the union of their pages.
- Moving the research's other uses of the Mac's service (the graph page, the nights page, the development extension's log).

## Decisions (the person, 2026-12-02)

1. **The worker is a small program driving Chrome's page,** not the extension loaded in that Chrome.
2. **Stream addresses are stripped on the worker, and private and hidden items are kept,** for the models. The person's call, made at the gate with the count in hand: in the newest 5,000 stored fan pages (answers 822,628 to 831,582) 15 of 260,339 items are flagged private and none hidden. Bandcamp serves them to a logged-out reader with the flag; they are kept with it.
3. **The planner goes to the server, ported to its language,** as the training once ran there: a process the server starts. Not a second service and not Whatbox. The risk that creates is memory beside the API, which AC-18 measures before anything depends on it.
4. **The development extension's research fetcher is removed.**

## What the reviews changed, and what they did not

Changed: the trial became the real crawl against the Mac's queue with the Mac's fetcher off (the lead: 500 extra calls beside a live crawl break the one rate); the planner and the handover ship together (the lead: between them the frontier would dry up); the server sets every field of an answer but three and gives a one-time lease (security); it refuses a dirty answer instead of repairing it, so one checksum is true (the lead and security); one call in flight, a late answer still counted, the worker's clock choosing nothing, a closed list of what the browser may not do, the mapping kept in the adapter (host page); the upload route closed above the handover id; the logs' rule; the size, time and free-space limits.

Not changed, on purpose:
- **Skipping named ids in the night** (security, critical): the record that makes a span nameable is built (AC-12); the reader that skips it changes the jobs on Modal and is left until a key is known to have leaked (the person's call, 2026-12-02).
- **Refusing a key after unanswered leases** (security): with one worker, refusing it and waiting for it are the same queue. The page shows the count (AC-26).
- **The server measuring the call's time itself** (security): a worker that lies about time already holds the browser; nothing on the server protects Bandcamp from it.
- **An empty profile at every start** (security) against one kept profile (host page): the kept one is today's behaviour and makes fewer new anonymous clients.
- **The UX review** was not run: nothing visible changes but the operator's page, which keeps its content.

## BP-3, the amendment this needs

BP-3 read: "Stream URLs and private items are removed before anything leaves the Mac". Amended 2026-12-02, the person's call: "Stream URLs are removed on the machine that fetched an answer, before it is sent anywhere, and the server refuses an answer in which one is left. A fetching machine is never logged in to Bandcamp, holds no one's session and holds no copy of the archive." The rest of BP-3 is untouched.

`GATE: PASS`
