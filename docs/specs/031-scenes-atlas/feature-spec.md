# 031 The scenes atlas, in production, feature spec

Status: planning 2026-12-05, at the person's ask (research session `scenes-stability`'s background). Server and jobs
only: nothing drawn on any client. The Android scene radio and a scene filter on every list (feed, fan pages, Like
this, and others) are later specs, built on what this one serves. Reviewed by project-lead, ux-reviewer,
host-page-reviewer and security-reviewer 2026-12-05; their findings are folded in below ("What the reviews changed").

## Why

`ml/research/scenes2/` found a music atlas the person recognises: Leiden communities over the co-purchase and
candidate-model graphs, merged into a tree, cut per fan by how their purchases actually split (`cut.py`'s
`cut_share`). The frozen arm (`both-b`, 1,000 leaves, linkage tree, 11,724 sub-leaves, cut 20, lift 1.357 on the
held-out sample) is the best the research has found and the person has reviewed eight of their own ten nodes as
scenes they have. Two features wait on it: a radio on Android that finds a scene by typed words, and a filter on
every list that narrows it to one scene. Neither can be built until a fan's scenes are a named, server-served thing,
refreshed as their collection grows and as new albums arrive. This spec is that: the atlas taken from research into
production, every listed fan's cut computed nightly, and the reads those two features will need.

The atlas itself is **frozen**: this spec does not retrain or re-cluster it. The `scenes-stability` session is still
measuring a warm-started reclustering a stale atlas would need and has not landed a plan (`ml/research/scenes2/PLAN.md`
phase 4, not yet gated); until it does, a newly sold album that has no scene of its own is placed into an existing one
by a simple, named rule, not reclustered in. Likewise the lead session writing `ee592b54f0f0.json` (every node's
name, sentence and search aliases) has not finished; until it lands, a scene's name is read off its own top artists.

## What

- **The atlas is a production artefact, versioned like every other kind the night serves.** The frozen tree, its
  weekly placement of new albums and the names file (once it exists) move from the research volume into the jobs'
  own keep the same way the candidate model's vectors already do: with a hash, a run name, and an entry in `/night`
  and `/ops` saying which version is in service. Nothing here reads a research-volume path directly from
  production code.
- **Every listed fan's scenes.** Each night, from their collection in the dataset release, the fan's cut of the
  atlas (per `cut_share`, up to 20 nodes), each node with a name, its altitude in the tree (so a client can tell a
  broad node from one of its own children when both are in the cut) and how many of the fan's purchases it holds.
  Served the way `/recs` already is: the existing per-fan file kind and route, a fan's own token, nothing of one
  fan's cut reachable by another.
- **An album's scene, in the asking fan's own terms.** A batch of album and track keys gets back, for each one,
  the node of the *asking fan's own cut* it falls under (the node a client would draw a filter chip for), the
  global scene underneath it (the same for every fan, for anything that compares across fans later), and whether
  the key is unplaced (known to the atlas, not yet in any scene) or unknown to it at all — three different answers,
  not one "no scene" for both of the last two, so a filter does not quietly treat this week's new releases as if
  they had been checked and found scene-less.
- **Search.** Typed words, in any order and any of them a partial word, find scenes by their name, their sentence
  and their search aliases, every word required to match, ranked by how many words matched and then by the
  scene's size. No full-text index: a few thousand scenes is a linear scan in memory.
- **A scene's radio.** For any scene, up to 200 of its albums ranked by how many fans bought each one, each with
  its title, artist, art id and lead track id — the same fields `/like` already answers a card with, so a client
  can draw and start playing a card without a second call. No Bandcamp URL: a client builds that the way every
  other card does, from the adapter (BP-4). Owned or already-heard albums are not excluded here; a client that has
  that on-device already is in a better position to do it than the server.
- **Weekly placement of new albums.** An album that first has enough buyers to enter the candidate model's graph,
  but was not there when the atlas was built, has no scene until it is placed. Once a week: for every such
  unplaced album, look at its nearest 5 neighbours in the candidate model's own weekly file (`vectors.db`'s `near`
  table, spec 025 slice 2 — already made, no new graph to build); count only neighbours that the *frozen* atlas
  itself placed (never one placed by an earlier week's run, so a week's guesses cannot compound into the next);
  with at least 2 of those 5 agreeing on one sub-leaf, the album joins it; otherwise it stays unplaced and is
  looked at again the following week. **Revised after the hit-rate check (task 6):** the draft's "at least 3
  neighbours and a majority over them all" rule measured only a 44% hit rate against real data (920 of 2,096
  genuinely new albums); "2 of the nearest 5 agree" measures 83% on the same data, with no change anywhere else
  (same data source, same "frozen only" rule, same schema) — see `impl-spec.md`'s "Placement's hit rate" section
  for the numbers. This is explicitly the fallback rule, not the warm-started reclustering the `scenes-stability`
  session is working out; when that plan lands, it replaces this one (a follow-up spec).
- **Names, with a fallback.** *Landed during this spec's drafting (2026-12-05): the lead session's file,
  `/vol/scenes2/names/ee592b54f0f0.json` (1,389 entries — every one of the 974 leaves, 268 sub-leaves and 147
  upper nodes a validation fan's cut, the person's own cut, or a coarse leaf reaches), is read and taken into
  production the same way the atlas itself is, with its own version recorded (AC-9, AC-10).* It does not name
  every node the tree has — only the ones worth naming by that rule — so a cut that lands somewhere else (a fan
  outside the research session's own samples can do this) falls back to the name of its nearest named ancestor:
  always at most one hop for a sub-leaf (its own leaf is always named), and usually at most a few for an upper
  node. 51 of the file's entries are themselves redirects (`same_as`, a leaf too small to split, where the
  sub-leaf and its leaf are the identical set of albums) and carry no name of their own; the same ancestor walk
  resolves them, since a redirect's leaf is always its direct parent. Three of a node's flags change how it is
  offered, not what it is named: `not-a-scene` (14 of them: sample packs, backing tracks) is left out of search
  results, though it still answers directly if something already has its id (a fan's own cut, say); `blob` and
  `catchall` rank below an ordinary match in search, never hidden. A scene's id is what is stable; its words can
  change with a later names file, with no separate flag the person has to flip.
- **The old scenes step and route go, not just the shape they answered.** `ml/research/lead/scenes/scenes.py`'s
  nightly run (27 minutes, `ml/service/nightly-server.sh`'s `scenes` step today) and the state it carries forward
  between nights (`gammas.json`, `levels.npz`) are removed in the same change that lands the new one; the server's
  `GET /scenes` becomes this spec's answer, not a second shape served beside it.

## Acceptance criteria

- **AC-1.** After a night that follows an atlas being in service (the frozen tree plus whichever placement run is
  current — not necessarily one that ran that same night), every currently listed fan has a scenes answer: a list
  of their cut's nodes (at most 20), each with a name, its altitude, and a count of the fan's purchases in it,
  built from their collection as of that release.
- **AC-2.** A fan with zero purchases in the release (`cut_share`'s starting set is every top scene holding *any*
  of the fan's purchases, so even one purchase yields a one-node cut) gets an answer with an empty list, not an
  error and not `404`.
- **AC-3.** Before the first atlas has ever been taken into service, every scenes route answers `404 none`, the
  way `/taste` and `/like` do before their first file exists; the same status, whatever the reason, so a token
  holder learns nothing about listing state from it.
- **AC-4.** A batch of up to 2,000 album and track keys (the same `a123` / `t456` shape `/taste` takes), asked with
  the fan's own token, gets back for each key: the node of *that fan's own cut* it falls under (or none, if it
  falls under no node the fan's cut reaches), the global scene underneath that (the same for every fan), and
  which of three states it is in: placed, unplaced (known to the atlas, no scene yet), or unknown (the atlas has
  never heard of this key). A key answers the same whichever fan's token asks it, except for which of the fan's
  own cut nodes it falls under.
- **AC-5.** A search for `"detroit house groove"` matches a named scene whose name, sentence or aliases contain
  all three words, in any order, as whole words or as the start of a longer word (`"groov"` matches "groove"); a
  search with no matching scene returns an empty list, not an error. An unnamed node (resolved to its nearest
  named ancestor everywhere else, AC-9) and a node flagged `not-a-scene` are both left out of search: there is
  nothing of their own for a typed word to match.
- **AC-6.** A scene's radio returns up to 200 of its albums ranked by how many fans bought each one, each with its
  title, artist, art id and lead track id (`null` where unknown), read from the server's own kept data at ask
  time, never from Bandcamp; an album whose words are not yet known is left off the radio rather than shown blank,
  and the answer says how many were left off.
- **AC-7.** An album that first has enough buyers to enter the candidate model's graph this week, and whose
  nearest 5 neighbours (counting only ones the frozen atlas itself placed) have at least 2 agreeing on one
  sub-leaf, is in that sub-leaf's answer (AC-4) by the next night after the placement run; one with fewer than 2
  such neighbours agreeing answers AC-4 as unplaced, same as before the run. (Revised from "3 neighbours, a
  majority" after task 6's hit-rate check; see the "Weekly placement of new albums" bullet above.)
- **AC-8.** Nothing about one fan's cut, purchases or collection is visible through any route to a different fan's
  token; the global-scene, search and radio answers are the same for every fan's token, like the atlas data they
  read, and the three shared lookup functions behind them are never given a fan id to read the answer by.
- **AC-9.** A node the names file names (AC-1, AC-4, AC-5, AC-6) carries its name, sentence and aliases; one it
  does not carries the same, read from its nearest named ancestor (never an error, never a blank name). A node
  flagged `not-a-scene` is left out of AC-5's results; it still answers AC-1, AC-4 and AC-6 normally. A later,
  fuller names file replaces today's by the same mechanism, version recorded (AC-10), with no separate switch and
  no change to any node's id.
- **AC-10.** The weekly placement run, and the nightly computation of every fan's cut, show up in the operator's
  own account of the night (`/ops`, `/night`) the way every other step does: their time, their outcome, which
  atlas version and which names version the run used, and (for the placement run) how many albums were newly
  placed and how many are still waiting.
- **AC-11.** Every new route takes the fan's own token and nothing else (no public, unauthenticated route), is a
  `POST` with its arguments in the body (never a query string, so no id or typed word reaches an access log), is
  rate-limited the way `/like` and `/taste` are (a per-minute count, an in-flight cap, a deadline), and never logs
  a key, a search word or a scene's name or sentence — only counts and outcomes, as every existing route's log
  line does.

## Switch-off story

There is no client to switch off: this spec draws nothing. Its switch-off is the server's own, matching every other
nightly-fed route: with no atlas ever taken into service, or with a kept atlas file damaged or refused by the take
(as `vectors.db` and `index.db` already are), every scenes route answers `404 none` and nothing else on the server
is affected. A failure in the weekly placement run leaves the atlas exactly as the last good run left it (AC-3's
rule only bites before the very first run); a failure in a night's per-fan cut step leaves yesterday's cuts in
place, the way a failed `vectors` step already leaves yesterday's vectors (the night is not failed by it).

## Out of scope

- The Android scene radio screen and search box, and the scene filter on the feed, fan pages, Like this and
  elsewhere. Both read this spec's routes; neither is built here. (One naming flag for whoever builds them: "Your
  scenes" was the name of a different, now-retired feature — a fan-page sort by percentile overlap, replaced by
  Your taste on 2026-12-03, `design/decisions.md`. This spec's "scene" is a different thing, a named cluster; the
  word the person-facing feature uses is that spec's call, not re-litigated here.)
- The warm-started reclustering and the bimonthly rebuild the `scenes-stability` session is still measuring. This
  spec's weekly placement rule is a stated, named stand-in, swapped out whole by a later spec once that plan lands.
- Writing the names file itself (`ee592b54f0f0.json`): the lead session's work, read here when present.
- The person's corrections to a scene (merge, split, "does not belong"), `PLAN.md` phase 5: no route for it yet.
- A fan's taste-ordered radio (ranking a scene's albums by the asking fan's own score, as `/taste` already could):
  plain buyer-count ranking is this spec's whole answer; a second order is a follow-up if the Android radio wants
  one, not assumed here.
- A route that lets a device download every scene's name, sentence and aliases as one file and search on-device:
  considered (it would remove the search route and its limits entirely, and let a client browse scenes outside a
  fan's own cut), and set aside for now because the task this spec was asked to do is a *search* route; if the
  later client specs would rather have the file, that is their call to make, not a silent default here.
- Anything about the old, laptop-only "Your scenes" sort (specs 016/017, `127.0.0.1:8787/api/scenes`, a different
  local Mac service): not touched. Only the server's nightly step and route, and the files they fed, are replaced.

## What the reviews changed

- **project-lead:** AC-4 now answers in terms of the asking fan's own cut, not only the fan-agnostic global scene
  (a filter cannot be built from the global scene alone); the weekly placement rule now votes over the candidate
  model's existing `vectors.db` neighbours rather than implying a second, uncosted weekly graph build, with a
  named threshold and an anti-cascade rule (vote only from albums the frozen atlas itself placed); the atlas and
  the names file are now explicitly taken into production like every other kind, with their versions named in
  `/night`; the old scenes step and route are now explicitly removed, not left running unread; the radio gained a
  cap, named fields (reusing the Like index's card shape) and an explicit "no taste order, no owned-exclusion, not
  here" line instead of leaving those open; search is explicitly a bounded in-memory scan, no new dependency, and
  the client-side-file alternative is named and explicitly set aside rather than defaulted away from.
- **ux-reviewer:** a scene's name now has a stated cap (40 characters) and a dedup rule within one fan's cut, so a
  display chip never has to guess; AC-4 now distinguishes "unplaced" from "unknown" instead of answering both as
  "no scene"; each cut node now carries its altitude, so mixed-depth nodes in one cut are tellable apart; the
  "Your scenes" name collision is flagged for the later client spec, not resolved here (there is nothing to render
  in this one).
- **host-page-reviewer:** AC-6 no longer returns a Bandcamp URL (BP-4: that would be built outside `src/host/`,
  with no fixture, against the standing decision that a release's own page URL comes from the release call); it
  returns the same fields `/like`'s card does, and "read fresh at ask time" is now explicit about reading the
  server's own kept data, never Bandcamp. Confirmed: no selector, no endpoint, no manifest change, no client
  reference to v1 `GET /scenes` in any build, so this spec needs no further host-page-reviewer pass once revised.
- **security-reviewer:** every new route is now explicitly a fan-token `POST` with no query string (AC-11); the
  per-fan cut and the shared atlas data are kept in separate files on purpose, so there is no query to forget a
  `where fan = ?` on (AC-8's last clause); search is explicitly ruled out as an FTS feature (SQL injection surface,
  unneeded at this size); rate limits, an in-flight cap and a logging rule are now explicit (AC-11) rather than
  assumed from precedent.

## Decisions carried over from the draft, unchanged by review

- A scene's radio ranks by plain buyer count, the same count the Like index already ranks by.
- Every tree node that could ever appear in a fan's cut (every leaf, sub-leaf and ancestor up to the roots'
  children) gets a precomputed radio list, not only the leaves.

## Constitution gate (2026-12-05, against `docs/constitution/principles.md` read whole)

- **DEV-1** compliant: reuses the existing per-fan `scenes` kind and route, the candidate model's existing
  `vectors.db` neighbours for placement, and the Like index's own card shape for the radio; search is a bounded
  in-memory scan, no new dependency; the client-file alternative to search was named and set aside rather than
  built on top of the route (not both).
- **DEV-2** compliant: v1's shape and its step are named as removed, not left beside v2.
- **DEV-3** compliant: SQLite files and the existing `cut.py` module, nothing novel.
- **QUAL-1, QUAL-3** open by construction, satisfied by tasks.md: every AC above is testable and tasks.md will
  name the failing test each task starts from.
- **QUAL-2** addressed in the impl-spec's design (a reader class with no fan parameter in its shared methods,
  per-fan files kept apart from the shared atlas file).
- **QUAL-4** not applicable: nothing with a visual result ships in this spec.
- **SEC-1** compliant: no FTS5 or other place untrusted text reaches a query language; every key is checked
  against a fixed shape before it is bound; no secret in source.
- **SEC-2** compliant: every route's fan comes from the token alone (AC-11); the three shared lookup functions
  behind the fan-agnostic answers take no fan id (AC-8), so there is nothing for a future change to read it by
  mistake.
- **BP-1** not applicable: no host-page surface in this spec.
- **BP-3** compliant, no new amendment needed: the batch route sends ids of a list the fan is asking Bandpass to
  work on (a filter), exactly the category the 2026-12-02 amendment (spec 026) already opened; nothing that
  authenticates as the fan is involved, and nothing of the archive is served from one fan to another (AC-8).
- **BP-4** not applicable to this spec directly (no selector or endpoint here); upheld for the specs that will
  consume it, since AC-6 returns no Bandcamp URL for a later client to draw without its own adapter.
- **BP-5** not applicable: no manifest or permission change.
- **BP-6** compliant: AC-11 states the logging rule explicitly (counts and outcomes only; never a key, a search
  word, a scene's name or sentence).
- **BP-7, BP-8, BP-9** not applicable: no extension or design surface in this spec.

`GATE: PASS`.
