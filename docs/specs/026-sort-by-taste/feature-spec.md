# 026 Sort by your taste, feature spec

Status: drafted and clarified 2026-12-02 (the person's nine answers, below), then reviewed the same day by the project
lead, UX, host page and security, and revised (what changed is at the end). Not built. It depends on 025 (the new
night), which makes the vectors this sort reads; the plan both come from is `docs/tech/recs-serving-plan.md`.

## Why

Bandpass has two personal orders today, each with its own engine and its own reach. **Fans like you** on the feed
is a walk in the browser over the buyer lists the collection pass has read. **Your scenes** on a fan's collection
and on a band's or a label's page sorts by a file the night builds from scene communities, and exists in the
development build only. The phone has neither. Neither can sort discover, a wishlist or a Like this list.

The research's candidate model gives every fan a vector and every album a vector, and one against the other puts
what the fan buys next above the rest of a list three times in four: 0.77 inside another buyer's page or a label's
catalogue, against 0.45 to 0.71 for popularity and 0.68 to 0.72 for the list's own newest-first order
(`ml/research/FINDINGS.md` W24). It has an answer for every album sold before the model was trained, whoever's
page it is on. So one order, **Your taste**, can stand on every list of albums, on the web and on the phone, with
one engine behind it.

That number was measured on other fans' pages and label catalogues. **It was not measured on a feed**, where much
of the list is releases of the last days that the model places thinly or not at all. So the feed is a slice of its
own with a bar of its own (AC-12), and Fans like you goes only when that bar is met.

## Decided by the person, 2026-12-02

1. Sort by your taste is the candidate model's score, not the ranker's ("sounds good").
2. It replaces Fans like you.
3. The album ids of the list being sorted go to the Bandpass server and scores come back ("Ids to the server").
   This needed **BP-3 amended**, which the person did when the reviewers found the principle forbade it for their
   own feed, collection and wishlist: "remove that, we're past that point, now we're fully moving to server side"
   (`docs/constitution/principles.md`, BP-3, amended 2026-12-02 for this spec).
4. It is something the person turns on and off, on any list, a Like this list included ("sort by model is already a
   thing so people can turn it on/off if they want").
5. The store build is out of this: it does not reach the server, and the person updates that build later.
6. Your taste **replaces Your scenes** as an order: "replace it, your scenes is going to change. I want to look into
   the model, how it's labeled and how it's presented later (radios also). for now you can replace it." The order
   goes; the scenes, their nightly file and its route stay for that later work.
7. A new order row on **all three** surfaces that have none: a fan's wishlist tab, discover, and a Like this list.
8. **Both ways**, as every other order.
9. **Not on For you.**

## What

### The order

- **AC-1 One order, by one name.** Each surface below offers an order named **Your taste**. On it the list's albums
  are sorted by the fan's score, highest first; choosing it again reverses it. Its two directions are named
  "Closest to your taste first" and "Furthest from your taste first"; a receipt or an announcement says "by your
  taste" and "furthest from your taste first". Bandcamp's own order, where a row offers it, does not reverse.
- **AC-2 What is scored.** An album by its own score. A track bought on its own by its own score. A track that
  belongs to an album by its album's score. Anything with no score sorts after everything scored, in either
  direction, in the list's own order.
- **AC-3 The count is said.** A sorted list's status line says how many of its albums were scored ("Sorted by your
  taste, 48 of 60 scored"), so a sort over a few of many does not pass for a sort of all.
- **AC-4 It applies as the surface's orders apply.** On the feed, choosing it sets the rail's pending state and takes
  effect on Rebuild feed, as Order and Range do. Everywhere else it applies on the press. While the scores are
  being asked for, the chosen mark stays on the order the list is actually in and the row carries the sentence
  ("Sorting by your taste…"); the mark moves when the list is sorted.
- **AC-5 Not on For you.** The night's list keeps the ranker's order and offers no orders.

### Where (each a slice that ships alone)

- **AC-6 Slice A, the web's rows that exist.** A fan's collection tab, in the place of Your scenes (the whole
  collection is sorted: it is already read whole when an order is on, 013). A band's or a label's page, in the place
  of Your scenes. On another fan's collection a stored Your taste asks only on that visit's press (States).
- **AC-7 Slice B, the feed.** The rail's Order group, beside Fans like you until AC-12 is met, then in its place.
- **AC-8 Slice C, the web's new rows.**
  - **A Like this list:** the rail's own Order group while the Like this tab is active, with two orders, "List
    order" and "Your taste", in the tab's accent. This is the second of 027's two switches (the person,
    2026-12-02: "can it be two separate toggles? (today vs. model), (default vs. model sort)"): 027 says which
    engine made the list, this says whether it is drawn in the engine's order or by the fan's taste. It sorts the
    whole answer, before the device cuts it to what it shows. 027 adds a third choice there, Blended (the two
    orders fused by rank), from the same scores.
  - **A fan's wishlist tab:** the collection tab's row and its way of working (013): "Date added" and "Your taste";
    a wishlist longer than the page has loaded is read whole on a press ("Read all 143 to sort"), and Bandpass's own
    grid stands in Bandcamp's place while it is sorted, with "Show Bandcamp's grid" to go back.
  - **Discover:** a row with "Bandcamp's order" and "Your taste", placed so it cannot be read as Bandcamp's own
    sort menu. It sorts the results loaded so far; more results are sorted in; a change of Bandcamp's own filters
    or sort gives the list back to Bandcamp and the row returns to Bandcamp's order.
- **AC-9 Slice D, the phone.** A new order, Your taste, in the feed's orders and in the list orders of Owned,
  Wishlist and a band's screen; and on a Like this list, whose screen shows an Order head for that source only (For
  you, which shares the screen, shows none).

### Asking the server

- **AC-10 The ask.** The device sends the keys of the albums to be scored (an album's or a stand-alone track's id
  with its kind) and the fan's token, and gets back one whole
  number a key that it knows, from 0 to 1000, comparable across asks of the same night, with the night it is from.
  Ids it was not asked for are dropped, a number out of range counts as no score, and
  nothing from the answer is ever drawn as text.
- **AC-11 Limits and what is kept.** At most 2,000 ids an ask, asked for by the worker (never from the page), once
  per batch a list gains, for ids not already scored; a long list is sorted as its answers arrive, and the count
  in AC-3 grows. The server caps asks a fan a minute and ids a fan a
  day, checks the body whole and refuses naming the field and never a value, stores nothing of an ask and logs the
  fan and counts only (BP-6). Scores are held in the worker's memory only, never across two nights and never
  written to the device's storage.
- **AC-12 The feed's bar.** Before Fans like you is removed, a live pass on the person's own feed at the 7-day range
  reports the share of its albums that were scored. Under half, the feed keeps both orders and the slice is
  reopened with that number. At half or more, Fans like you, its note on cards and the code that sorts by it are
  removed in every build, and the loss of a card-level reason is logged in `design/decisions.md`.

### What leaves, and what does not

- **AC-13 Your scenes leaves as an order** with slice A: its rows and the code that sorts by it, in every build. The
  scenes' nightly file and the server's route for it stay (decision 6).
- **AC-14 A stored choice of a removed order** reads as the list's default order; the rest of the stored selection
  (filters, range) is kept.
- **AC-15 Plays and filters are untouched.** The order moves cards; it marks none heard and hides none. A play from
  a list in taste order says so in its origin (the list's own code with this spec's number; on Like this, the
  number 027 gives each engine and order), so the listen log can be read by it; nothing else of a play changes.

## States

- **Asking:** AC-4.
- **Sorted:** AC-3's line, in the surface's own heading where it has one.
- **None scored:** the list's own order, "Nothing here has a score yet."
- **The server did not answer** (no answer, too many asks, the server busy): the list stays as it was, the row says
  "Your taste: the server did not answer" with **Try again**. Nothing is hidden or blocked (BP-1).
- **The night has built nothing for this fan yet:** the list's own order, "Your taste is built overnight. Nothing
  to sort by yet."
- **Not connected or a refused token:** the order is in the row; a press changes nothing and the row says "Your
  taste needs the Bandpass server." A stored choice of it draws the list's own order and stays stored. A refused
  token goes through the sync's own standing and asks nobody again until the sync clears it (023 AC-11). A build
  with no server does not offer the order.
- **A stored Your taste on another fan's collection** (the owner, 2026-12-03: "require a press"): nothing is sent on
  arrival. The grid opens in the list's own order with the mark there, Your taste is offered, and the ask is made only
  on that visit's press of it; a selection written by another tab, or Recommendations switched back on, is not that
  press. On the person's own collection a stored Your taste still applies on arrival. The wishlist starts on Date
  added every visit, on any page.
- **Bandcamp changed** (a grid or a row's anchor the adapter no longer finds): the row is not drawn and the page is
  Bandcamp's; the development build says which shape was missing, by id only.

## Switch-off story

Choosing any other order, or the order again where it is the only choice, turns it off; each row's default is the
list's own order. With Recommendations off no order row offers it and nothing is asked. With Bandpass off the rows
are gone and every page is Bandcamp's. A failure while sorting leaves the list as it was.

**What is lost and accepted:** Fans like you works with the server away, since it is computed in the browser; Your
taste does not. The browser's graph and its collection pass are read by Like this's own walk (019) until 027
removes that walk; the person decided the same day that all three go ("Remove all three"), and 027's first slice
carries the removal.

## Out of scope

- **The night's side** (the vectors, their file, how fresh the model is): 025.
- **Sorting the tracks inside one album.**
- **For you** (AC-5) and the feed's other orders.
- **The store build.**
- **A score or a reason shown on a card.**
- **Keeping a wishlist once read:** it is read again on the next visit's press.
- **The browser's graph and collection pass:** removed by 027 (the person, 2026-12-02).

## What the reviews changed (2026-12-02)

Taken: BP-3 named and amended instead of assumed (lead, security); the feed measured before Fans like you goes
(lead); four slices that ship alone (lead); the ask's limits, the server keeping and logging nothing, a coarse
number in place of the model's own, the answer checked whole, the store named (security); the worker asks, not the
page (host page); each surface's apply rule, the unlatched mark while asking, Try again, the not-connected line,
the scored count, the second vocabulary, Bandcamp's order not reversing, Like this in the rail's own Order group,
the wishlist reusing the collection's control with "Date added" (UX); the wishlist sorting what is loaded and
discover giving way to Bandcamp's own filters (host page); a stored removed order keeping the rest of the
selection (host page over the lead's "delete the clause", which would have reset filters); the order recorded on a
drawn card (lead).

Changed again by the lead's review of the impl-spec, the same day: the wishlist is read whole on a press and
drawn in Bandpass's own grid, as the collection is (sorting the twenty cards Bandcamp has loaded cannot answer "what
of my wishlist should I buy", and moving its cards risks Bandcamp's own paging); a long list is sorted as answers
arrive; the scores are not stored on the device; an ask holds up to 2,000 ids.

Not taken: dropping Like this from this spec for 027 to own (lead): the person asked for the switch there in so
many words, and 027's engines differ in whether they need it. Dropping discover (host page rated it the riskiest):
kept at the person's word as the last part of slice C, with the grid's handling left to the impl-spec, which must
choose between standing in for it and re-applying on each batch before any code.
