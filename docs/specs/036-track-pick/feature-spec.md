# 036 The track an album plays, feature spec

Status: clarified, reviewed (project lead, UX, host page, security, ML research) and gated 2026-12-15. Not built: the
check (AC-0) decides which pick ships, and the impl-spec is written from its result. Builds on 025 (the night's
vectors), 026 (Your taste), 027 (Like this), 032 and 034 (Radio).

## Why

The person, 2026-12-15: "if the album is not consistent in terms of music or genre (e.g. various artists, long albums or
an album with an ambient intro track but then hard techno) the radio feels a bit random. usually I can find a track in
the album that I'm like yeah this makes sense but since that's not played it sounds weird."

The lists are right at the album and wrong at the track. The server names one lead track an album, whatever the list is
about: the one Bandcamp features (`ml/dataset/build.py`, `like_index.py`), or where the album is known only from a track
bought on its own, that track.

What we know (`ml/research/r2/tracks/critique-2.md`, October, a graph a small part of today's): among an album's tracks,
the one bought most on its own is the one a fan buys 38.7% of the time, against 35.9% for the featured track and 33.3%
for the first. Where the track bought had an earlier buyer it was 55.3% against 40.7%; where it had none, 23.7% against
30.1%. 014 once led with the most bought track; that went with the browser's own recommendations (027). That a pick made
for the list's own context does better still is this spec's bet, not a finding.

## What

**A track is known by the fans who bought it on its own.** A list plays, of each album, the track whose buyers are
nearest to what the list is about.

| List | Nearest to |
| --- | --- |
| A radio | the radio's scene |
| Like this | the seed |
| For you | the fan |

**Albums start on** is a choice on every feed and list: **First**, **Featured**, **Your taste** (026's name for the same
thing). A radio and a Like this list have a fourth, **Best fit**, the pick of the table above, and start on it. On For
you the best fit is Your taste, so it is offered once, as Your taste, and is the default there.

## Decided by the person, 2026-12-15

1. The choice is remembered for each list, not one for all.
2. Radio, Like this and For you show the choice too, with the best fit as the default.
3. A pick may be a track the person owns or has heard: the best fit, always. This replaces 014 AC-10's rule that a
   recommended album never leads with an owned track, for Best fit and Your taste.
4. Android first, then the web.
5. A track needs two buyers to count.
6. 2026-12-16, replacing 2 for the radio: **one setting for all radios**, "Radio albums start on": **Default** (as today, the
   featured track, and the default), **Popular track** (most bought), and the second best method of the check, **Closest to the radio** (round 3: it did not pass
   its bar and is offered to listen to, at the person's word). It lives in
   Settings; a radio's own sheet has no "Albums start on". Where an AC below says Best fit for a radio, this stands instead.

## Acceptance criteria

### The check

- **AC-0** Before anything is built into the night, two bars, both written down and hashed before the run
  (`ml/research/tracks2/`):
  - **By purchase**, for the fan, the seed and the scene each: whether the pick names the track a fan went on to buy,
    against most bought and against featured, on fans the model never saw and purchases after its day.
  - **By ear**, for the radio, which no purchase can judge: mixed albums with two picks each in an order the person
    cannot read, and some albums that are not mixed, to see that nothing that was right is made worse.
  - And how many of the radios' albums have a track with enough buyers, and how often the pick is not the featured one.
  - A context pick that does not beat most bought does not ship; most bought ships in its place, if it beats featured.

### The pick

- **AC-1** A list about one thing and a list about another may start the same album on different tracks.
- **AC-2 No evidence, no guess, and never one fan's purchase.** A track counts only with at least a floor of distinct
  buyers: two (the person, 2026-12-15). Under it the track has no evidence anywhere: not in a
  list, not in a file the server serves from. A purchase a fan's page flags private counts for nothing here, nor
  one flagged hidden, though our data has never carried that flag (blank on every row of v36): the floor is the
  protection, the flags are not.
  An album with no track over the floor plays its featured track, as today.
- **AC-3 A pick never costs an album its turn.** The pick is tried against the tracklist the play already reads: not
  there, or not streamed, it is the featured track, then the first that plays. This holds for every item of a running
  queue, for Queue and for Play all, not only for the card pressed. No pick is the reason an item is skipped.
- **AC-4 No call to Bandcamp is added.** Nothing is read from Bandcamp to choose, to show or to check a pick: First and
  Featured are settled inside the read the play makes anyway. A row does not name the track it will start on.
- **AC-5 What follows is as today.** Where a surface plays the rest of the album after the start, it plays on from the
  start; the tracks before it are not played. Where it plays one track an album, it still does.
- **AC-6 A play never waits on a pick.** Picks arrive with the list, or are asked for once as a list is drawn and never
  at the press; a press before they arrive, or with the server away, starts on the featured track.
  One exception: Play on a radio's tile, which waits for the radio's list anyway, waits for its picks after it, a second at most.
- **AC-7 A track chosen by hand wins.** A press on a track's own row, a track queued by hand and a track sold on its own
  are never moved.

### The choice

- **AC-8** First is the lowest-numbered track that plays; Featured is Bandcamp's; Your taste is the track nearest to the
  fan. One choice is kept on the device for each of: the feed, For you, all radios, all Like this lists, Owned, Wishlist,
  other fans' pages, artists' and labels' pages, discover. Until it is touched, a radio, Like this and For you start on
  their best fit and every other list starts where it does today.
- **AC-9** The choice moves nothing that plays: the track playing and the queue already made stay; the next press uses it.
  A press on the album that is playing is still pause, whichever of its tracks plays.
- **AC-10** The choice stands with the order, apart from the filters, under the heading "Albums start on", as one group
  a screen reader reads as a choice of one. A filter's Reset leaves it.
- **AC-11** Your taste and Best fit are offered only on a connected device. When the server has no picks for a list, one
  line under the group says so ("No picks yet. Albums start on their featured track."); the choice stays as it was.

### The record

- **AC-12** A play says how its track was chosen, one of five fixed words (fit, taste, bought, featured, first) and what
  was really played, never the pick as it was asked for. The word never carries a radio's, a seed's or an album's name.
  It describes; it is not an experiment, and no comparison is read from it as one.
- **AC-13** The fan a pick is for is the token's fan, never a field of the ask. An answer holds ids only and is checked
  whole before any of it is used; an album it was not asked about is dropped. Asks share 026's limits, and a log line
  holds counts.

## States

- A night with no picks, or before the first: every list as today, with AC-11's line where a pick was chosen.
- A device older than the server ignores the picks: they travel beside the featured track, never in its place. A
  device newer than the server plays featured.

## Switched off

Featured, on any list, is Bandcamp's own lead track. With Bandpass off, Bandcamp's own player is untouched throughout.

## Slices

- **0** the check. **A** the night, the server and the phone. **B** the web: the feed, a fan's page, an artist's page,
  discover, For you and Like this.

## Out of scope

- iOS: 035 takes it from the phone's behaviour when it is built.
- Audio. It would cover every track, and it means fetching streams in bulk, which Bandcamp's terms forbid.
- Tracks as items of their own in the candidate model, which would train every model again.
- Splitting a compilation into its tracks as list items. The album stays the unit.
- Ranking mixed albums lower in a radio: looked at after the check has shown how many there are.

## What the reviews changed

Taken: the floor and the hidden purchases (security); the two bars, the as-of rules and no new catalogue items (project
lead, ML research); the resolution inside the play's own read, the pick on every item of a run and beside the featured
track (host page); Your taste as the name, the buckets, what happens mid-play, the unavailable line (UX).

Not taken: cutting First, and cutting the choice from the feed and the grids (project lead): the person asked for both.
A floor of five (security): the person set two. What two leaves open: a listed fan
who is one of a track's two buyers could tell from a pick that someone else bought it, and roughly their taste, not who.

## Gate, 2026-12-15

| Principle | | Evidence |
| --- | --- | --- |
| BP-1 | compliant | AC-3 and AC-6: a missing pick is today's play; Bandcamp's controls are not touched |
| BP-3 | compliant | AC-2's floor and AC-13: no answer rests on one fan's purchase; the ask is album ids, allowed since 2026-12-06 |
| BP-4 | compliant | AC-4: no selector and no endpoint added |
| BP-5 | compliant | no permission added |
| BP-6 | compliant | AC-12, AC-13: five fixed words and counts |
| BP-7 | compliant | AC-8: the choice is kept on the device and works with the server away |
| SEC-2 | compliant | AC-13: the fan is the token's |
| QUAL-1, 3 | to be held | each AC above is testable; tests come first in `tasks.md` |
| QUAL-4 | to be held | `docs/usability/036-track-pick.md`, with the impl-spec |
| DEV-1 | compliant | nothing is built before AC-0 says it earns its place |

GATE: PASS
