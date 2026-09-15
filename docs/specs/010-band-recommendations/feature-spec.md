# 010 Band-level recommendations, feature spec

Status: draft 2026-09-14, the person's call after the first public release; clarified with the person the same evening; revised after the four reviews (project lead, UX, host page, security); constitution gate below. Product-level; the how is in `impl-spec.md`. Builds on 009 (the pass, the graph, the tab, the cards, the held-out score) and changes what the model counts.

## Why

009 recommends releases by a random walk over items: the person's items, the fans who bought them, what those fans bought. Items are the sparsest unit there is. Two fans rarely own the same exact release, so on this account, after a day of collecting, almost every card reads "1 fan who owns 9 of yours": one close fan's whole recent page, ordered by obscurity. A fan with a small collection, or one whose taste sits away from the crowd, gets nothing usable at all, and the fix is not more calls: the graph would need thousands of pages before two neighbours agree on an item.

Bands aggregate many items each, and every item the device knows carries the id of the band that sells it: the person's collection, every fan page, every buyer list's item. Two fans who share no release still share bands; a fan with ten items has ten bands. Scoring at that level makes the model useful from the first pass and keeps working when the graph is thin. Labels and tags are known for fewer items (only releases the person has opened carry them) and join as lighter terms where they exist.

**What is different from 009, said plainly.** 009 asks "which fans bought what you bought, and what else did they buy". This asks "which bands do you buy from, which other bands do fans like you buy from, and what have those put out lately". It reads the same fan pages and buyer lists, adds one call per band for its recent releases, and scores releases by affinity rather than by walk mass. The item walk survives as a bonus where item neighbours exist. **Why the feed is not enough:** the feed shows new releases only from bands the person follows and only for thirty days; the bands they buy from and never followed, and the bands fans like them buy from, appear nowhere.

**The boundary widens, and the policy says so.** 009's graph grew only from fans who share an item with the person. This spec also asks the discography of bands the person buys from and of bands the model reached, and, lazily, the buyer lists of a few of those releases, so the graph also holds buyers of releases by bands the model reached. The privacy policy and `research/fan/FAN_REFERENCE.md`'s boundary line are amended in the same change (AC-16).

## What

1. **The profile.** The person is a weighted bag of seller band ids built from their collection: an owned item counts 1, a wished one 0.5 (009's `WISH`); no recency weighting (the person's call). A label term and a tag term are added only for releases the release cache already holds (opened on some page; `label_id` and `tags` come from that call alone): they are sparse by design, no call is made to fill them, and each is declared so in the status. The label term weighs half the band term; the tag term a fifth, and a tag counts less the more cached items carry it (normalised over the cached subset, the same subset for every Generate of one snapshot). Other fans get a band bag from the page 009 already fetches; their label and tag bags come from the same cache and are sparse too.

2. **Neighbouring bands.** A band is a neighbour when fans like you buy from it: the closeness of the fans who bought from it (by band-bag overlap with the person, discounted by their collection size) summed over their purchases, discounted by how many fans in the graph buy from it at all so the biggest names do not win by size (Taste sets this discount's strength, as it sets the walk's). The person's own bands are neighbours too, at full weight. A label is a neighbour only through its `label_id` on cached releases; a label known by name alone scores nothing and is never called (the name is not unique and carries no id to call; reviews 2026-09-14, overriding the "both, exact first" answer at clarification).

3. **Three sources of candidates, in this order of cost.**
   - What close fans bought lately: their pages, as 009 fetches them.
   - The recent releases of bands: one call per band returns its discography; the last twenty releases are kept with their dates and the fields a card needs (title, artist, art, type, band). Order of asking: the person's own bands that they do not follow first (followed bands' releases already reach them through the feed and 008), then neighbouring bands most-neighbouring first, then followed own bands. A band is asked again no sooner than 008's rule: one day when it released inside the last 90 days, seven days otherwise (one store shared with 008, the `band:` prefix already in the never-sync registry).
   - Who bought a band-sourced release: **lazily**, through 009's shown-card path (a card on screen asks its buyer list through the scheduler, at most 120 per page session, behind on-screen work), never eagerly per band; never for a future-dated release (a preorder's list is empty). So the release joins the graph like any other and its buyers can become fans like you.
   - Discover by tag is not a source in this spec (out of scope below).

4. **The score.** A candidate release scores by its band's neighbour weight, plus its label's at half where a `label_id` is known, plus tag affinity at a fifth where tags are known, plus a bonus for the 009 walk where the release has item neighbours (fans like you who bought that exact release; the walk's β applies there). Owned, wished and "Not for me" releases are excluded. Under Recent only releases from the last window are candidates, as 009's setting says; Seed bounds the profile's window as it bounds 009's seeds.

5. **Variety.** The top twenty carries at most three releases from any one band, three from any one label, and three drawn from any one fan's page; the band cap wins when two bind. The rest fill in by score, deterministically (score, then key).

6. **The cards say why, by source.** The story line follows the source: "Fans like you bought this." for the three fan-backed forms, "Close to what you buy." for the tag-only form, where no fan is counted; a tag-only card draws no supporters note and no thumbs. The reason line is one of four short forms, chosen in this order when several apply: "more from <band> · 3 fans like you", "on <label> · 4 fans like you", "3 fans like you" (the walk bonus alone), "Shares tags with 12 of yours" (tags alone). Counts are of fans, except the tag form, which counts the person's own items; never scores. Each form singularises. The reason wraps at the column's width rather than push the count out; the count never clips; no title or accessible-name attribute carries it (009 AC-18 forbids content in attributes, which the kit's own gate enforces; the UX review's clipping note yields to it). Proper nouns keep their own casing, the rest is sentence case. The name is text, never a link, rendered as a text node and never in an attribute; the reason reads as a sentence when announced (an en space before it, not the note's middot). Counts in the reason are the UI face with the locale's separator, and the supporters count beside them is brought to the same face and grouping. The sidebar, the actions, the thumbs and the tags stay as 009 draws them.

7. **Fans like you** are ranked by band-bag overlap with the person (labels where known), discounted by collection size, not by shared items. Their card's line reads "6 of your labels and 14 of your bands · 3,918 items"; a zero term is dropped ("14 of your bands · 3,918 items"); a fan with neither is not a candidate; the story line and the "recent purchases you don't own" line are 009's. This supersedes 009's AC-8 ranking rule.

8. **Two models, one snapshot, one score.** Generate runs the new model and 009's walk on the same snapshot. The hold-out is leave-one-band-out: for each held-out purchase, every item of its band and label leaves the profile for the score pass, so the model cannot recover it by remembering the band. The panel shows the new model's score as 009 did; the walk's score is written to the result record only, as counts in 009's `score` shape, the held-out sample never stored or shown (the person's call at clarification). The dual run has an expiry: it ends with the next spec after the person decides whether the walk stays as the bonus term or goes.

9. **The pass grows by one phase, interleaved.** The person's own bands are asked one call in four during the buyers phase, as 009 interleaves fan pages, so band-sourced candidates reach the model within the first session; neighbouring bands are asked after the fan pages, most-neighbouring first. All of it under 009's lease, interval, reserve and the shared budget, plus a rolling 24-hour cap of 300 band calls counted across passes and tabs in the shared scheduler state; when spent, the band phase is skipped and the rail says so. A pass is one lease-run. Shape failures are counted per call kind: three consecutive band-detail shape failures stop the pass as "changed" independently of the fan-page counter; a 404 or 410 for a band is a tombstone, never counted toward "changed". Eviction of a band record keeps `{bandId, fetchedAt}` as a check record honoured by the freshness rule, so an evicted band is not re-asked every pass.

10. **Before any band is asked.** On the first pass, and whenever background fetching is off, the band cache is empty: the feed still builds from the walk and tag terms; the rail's status reads "No band asked yet · reasons improve after the next pass"; the empty feed's text and action are 009's.

11. **Status.** The graph's status row gains the bands and labels held ("7,975 fans · 1,030 releases · 412 bands · 96 labels"); the last band call gets its own line beside the job row ("Bands last asked 2 h ago"); the phase line is counts and times only ("asking discographies · 12 of 300").

12. **Off, Forget and the switch.** The same Recommendations switch as 009; nothing new in the popup; no manifest change and no new permission. Forget deletes the band cache with the rest; the profile is never stored. Off removes everything 009 removes.

## Acceptance criteria

- **AC-0 The probe and the fixtures come first.** Before any adapter code: one live probe of an artist's and of a label's `band_details`, recorded with the date in `research/following/FOLLOWING_REFERENCE.md` (does a label's answer carry `discography`; is an entry's `band_id` the artist's or the label's; is `artists[]` the roster; the discography's ordering; the largest answer's size), and two fixtures in `src/host/__fixtures__/` (`band-details.json`, `band-details-label.json`) listed in `fixtures.test.ts` and passing the identifiers gate, carrying: `artist_name` null and set; `item_type` album, track and an unknown value; `release_date` valid, future, empty and malformed; an entry whose `band_id` differs from the queried band and one with none; `art_id` 0 and null; a truncation case at the parse cap; an error envelope and a 404 body.
- **AC-1 The profile.** From a fixture snapshot the model builds the band bag (owned 1, wished 0.5, no recency), a label bag from cached `label_id`s at half weight, and a tag bag from cached tags at a fifth, normalised over the cached subset; a release outside the cache contributes its band only; no call is made to fill the profile.
- **AC-2 Neighbours.** On a named synthetic graph (three fans, six bands, stated overlaps) the asserted order holds: a band bought by fans with high band overlap outranks one bought by many distant fans, and a band every fan buys from is discounted by that count.
- **AC-3 Sparse collections get a varied list.** On the recorded real snapshot of 2026-09-14 (counts and keys only), the top twenty draws from at least eight distinct bands and five distinct source fans, against 009's observed "1 fan who owns 9 of yours" on every card; and a fixture snapshot of ten owned items with no shared item and one cached discography yields twenty recommendations with reasons.
- **AC-4 Calls and their ceiling.** The only new call is `band_details`, one per band, in the stated order, at most 300 in any rolling 24 hours across passes and tabs, at 008's freshness; band-sourced buyer pages are 003's call through 009's shown-card path, at most 120 per page session, none for a future date; nothing else new. Steady state on this account: about 300 band calls a day for the first three days, then the refresh rate (about 120 a day). No manifest change.
- **AC-5 What is kept is bounded, named field by field.** The band store is 008's `band:` store widened: id, name, kind, fetch time, the last twenty releases each with key, type, title, artist (from `artist_name`, else the band's name), art id, band id and release date; capped at 2,000 bands with least-recently-used eviction that keeps a `{bandId, fetchedAt}` check record; the projection names every kept field and spreads nothing; `bio`, `location`, `sites`, `artists`, `merch`, `shows`, `navbar_titles`, `bandcamp_url` and every image id but `art_id` never survive the parse, and 008's hygiene bans apply. Each kept release is also written to the graph's items record so a card draws with no call; `supporters`, price, buyability and `is_set_price` stay unknown until 002's release call on dwell, and the purchasable filter treats unknown as "not yet judged" and says so. The profile is derived at each Generate from the snapshot and never persisted, so there is nothing of it to forget; the result record holds only the reasons' names. A custom domain in the answer is never fetched.
- **AC-6 Variety.** No band, label or fan page accounts for more than three of the top twenty when other candidates exist; the fill is deterministic.
- **AC-7 Reasons by source.** Every card's reason is one of the four short forms chosen in the stated order, singularised, with the story line following the source; the band or label name is passed as the kit's `reason` prop, rendered as a text node, bounded at 120 characters by the adapter, wrapping rather than clipping, never a link, never in an attribute; the result record carries the name as a bounded string in its schema, re-validated on read.
- **AC-8 Two scores, one hold-out.** Generate computes the held-out score of the new model and of 009's walk on the same snapshot with the same leave-one-band-out hold-out; the panel shows the new model's; the result record keeps both as counts; the sample is never stored or shown; the dual run ends with the next spec after the person's call.
- **AC-9 Exclusions and settings.** Owned, wished and "Not for me" are excluded; Recent, Taste (the band discount and the walk's β) and Seed apply as stated.
- **AC-10 Off, Forget, the boundary and the registry.** As 009's AC-1, AC-4, AC-5 and AC-14, extended to the band store: under a prefix already in the never-sync registry (`band:`), deleted by Forget and by the switch, covered by the registry test; the derived profile is never stored.
- **AC-11 Fixture first, loud failures.** The adapter is written against AC-0's fixtures; a shape change fails that test first; three consecutive band-detail shape failures stop the pass as "changed", counted per call kind; a 404 or 410 is a tombstone; a rate limit stops the pass for the hour as 009's AC-13.
- **AC-12 Privacy mechanics.** Nothing leaves the browser; no name, score or key in a DOM attribute; the egress test's banned identifiers grow by `band`, `bandName`, `label`, `labelName`, `tag` and `reason` (bare `name` stays allowed: every catch logs `Error.name`, a kind); the pass record, the driver state and the popup line carry counts, kinds and times only.
- **AC-13 Honest status.** The status row's counts, the "Bands last asked" line, the "No band asked yet" state and the phase line as stated in What 10 and 11.
- **AC-14 Trust.** The band write, the band read and the snapshot's band records are admitted and schema-validated as 009's AC-19 requires: `id` an integer, `kind` an enum, `name` a bounded string, each release key matching `^[at]\d{1,16}$`; an invalid record is dropped, not stored.
- **AC-15 Design log and contracts.** The reason and fan-line copy, the source-dependent story line and the status counts land as one entry in `design/decisions.md` with **Design system impact**, `Recommend.d.ts`'s example strings are updated with them, and `docs/usability/010-band-recommendations.md` carries the scenarios.
- **AC-16 The policy.** `docs/store/privacy.md` and `research/fan/FAN_REFERENCE.md` say the graph also holds buyers of releases by bands the model reached, in the same change as the code, and the gist is republished before the release that carries it.

## Decided at clarification (2026-09-14)

Band calls: the person's own bands first, neighbours at lower priority. Buyer pages: the five newest per band (overridden after the reviews, below). Labels: the label's band id when the release sits on it, else the name (overridden after the reviews, below). Fans like you: by band and label overlap. Tags: normalised by frequency and weighted a fifth. No recency weighting in the profile. The walk's held-out score is logged in the result record, not shown. Reasons in the short form.

## Decided after the reviews (2026-09-14)

- **Labels by id only.** A release's label is its `label_id` from the release call, held only for cached releases; a name is not unique and a name-only label has no id to call. The "else the name" half of the clarification answer is dropped (host page, security).
- **Buyer pages lazy, not five per band.** Eager buyer lists for 300 bands were 1,500 calls per pass for items nobody looked at, the shape a rate limiter is built to notice; they are dwell-driven and capped at 25 per pass (host page, project lead).
- **The tag and label terms are declared sparse** rather than filled by a second call: no `tralbum_details` is made for the profile (host page, project lead).
- **Leave-one-band-out** for the score, or the comparison flatters the new model (project lead).
- **Own bands not followed come first**; followed bands' releases already reach the feed (project lead).
- **One band store with 008**, 008's freshness rule, a check record on eviction, per-kind shape counters, a rolling daily cap: the pass's brakes after the budget rose to 2,000 (host page).
- **Copy:** relation words in the reason, a source-dependent story line, singular and zero forms, clipping, the status row's shape, the first-run state (UX).
- **The profile is not persisted** (DEV-1): derived per Generate, so no store, no registry line, nothing to forget; the security review's registry point applies to the band store alone.
- **Lazy buyer lists ride 009's shown-card path**, its existing per-session cap, rather than a new counter.
- **Not changed:** the walk stays as a bonus term with a logged score and an expiry, not a permanent dual run; discover by tag stays out of scope.

## The switch-off story

Recommendations off: no band call, no pass phase, nothing drawn; the tab is gone; Bandcamp's list is restored. Forget deletes the band store with the graph. The 009 result on disk remains valid and is shown until the next Generate.

## Out of scope

- Discover by tag as a candidate source (a later spec; the adapter exists).
- Label pages as a browsing surface, and 008's follow list and its pass.
- Any change to the cards' layout or to the rail beyond the reason text, the story line and the status counts.
- Removing 009's walk code (it stays as the bonus term and the comparison model until the expiry).
- Anything leaving the device.

## Constitution gate (2026-09-14, principles read fresh)

| Principle | Status | Evidence |
|---|---|---|
| DEV-1 (MUST) | compliant | One new call kind, one store shared with 008, the model swapped in the same worker; the walk kept as a term rather than rebuilt; the tag and label terms declared sparse rather than filled by a second call. |
| DEV-2 (MUST) | compliant | "Decided at clarification" and "Decided after the reviews" record every divergence, including the two clarification answers overridden; 009's AC-8 is named as superseded. |
| DEV-3 (SHOULD) | compliant | Bags and sums over the existing typed-array graph; no new store type. |
| QUAL-1, QUAL-3 (MUST) | compliant | Every AC is testable: AC-2's named synthetic graph, AC-3's counts on a recorded snapshot, AC-6's caps, AC-8's leave-one-band-out, AC-12's egress identifiers, AC-14's schemas; tasks name the failing test first. |
| QUAL-2 (SHOULD) | compliant | The band adapter, the band store, the profile, the scorer and the pass phase are separate modules with explicit side effects (impl-spec). |
| QUAL-4 (SHOULD) | compliant | `docs/usability/010-band-recommendations.md` (AC-15): the composed reason at card width, a tag-only card beside fan-backed ones, the first-run state, the status row. |
| SEC-1 (MUST) | compliant | Band and label names reach the DOM as text nodes through the kit's `reason` prop, bounded, never in an attribute (AC-7); the answer is projected field by field (AC-5). |
| SEC-2 (MUST) | not applicable | No server. |
| DATA-1 (SHOULD) | compliant | The band store's shape (008's, widened), the profile's key and the result record's schema change are in the impl-spec's Data and sync before code. |
| BP-1 (MUST) | compliant | Nothing new on the page but text in a root 009 already owns; off removes it all; a thrown band call is caught at the pass's boundary as 009's calls are. |
| BP-3 (MUST) | compliant | `band_details` is a same-origin GET with no crumb; nothing new is stored or messaged that authenticates. |
| BP-4 (MUST) | compliant | AC-0's fixtures before the adapter; the adapter in `src/host/`; per-kind shape counters (AC-11). |
| BP-5 (MUST) | compliant | No manifest change; `https://*.bandcamp.com/*` covers the call; custom domains never fetched (AC-5). |
| BP-6 (MUST) | compliant | AC-12 widens the egress test's banned identifiers to band, label and tag names; the pass record and the popup carry counts and times. |
| BP-7 (SHOULD) | compliant | Local only. |
| BP-8 (SHOULD) | compliant | The pass stays in the page under the lease as 009's does; the daily cap lives in the shared scheduler state, not in the worker's memory. |
| BP-9 (SHOULD) | compliant | The reason and status copy in the kit's faces and tokens; the supporters count brought to the UI face (What 6). |
| Background work (`docs/tech/decisions.md`) | compliant | One call at a time, five seconds apart, a visible tab, the lease, the reserve, the 429 stop, plus a rolling 24-hour cap of 300 band calls; lazy buyer lists under 009's per-session cap; the steady-state rate stated in AC-4. |

GATE: PASS
