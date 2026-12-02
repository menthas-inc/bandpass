# 027 Like this: a list a request, links to the last ones, and engines to compare, feature spec

Status: **drafted and clarified 2026-12-02 (the person's four answers folded in), before any review.** Product-level. Builds on 019 (the
tab, its field and cards), 020 (the server's answer, the phone's entry points) and 021 (the phone's list screen). It
depends on 025 for the vectors two of its three engines read; its first slice does not. The plan it comes from is
`docs/tech/recs-serving-plan.md` (the person's choices of 2026-12-02 are quoted there and in
`ml/research/v2-models/QUEUE.md`, D24 to D26).

## Why

Like this keeps its lists. On the web a list is stored a seed, ten at most, and shown again as it was; on the phone
the last list is kept. The person wants the opposite (2026-12-02): "I want the list to regenerate each time anyway
(on mobile too) so this is just the title of the track and time. we call the API again each time for it", "I should
be able to have as many of those open as I want at any point on web and phone. they shouldn't collide", and on the
phone "a new page to see the history of the user's like-this results in home. so I can go back and revisit songs
similar to an item."

And the engine is about to have rivals. The research measured three ways to answer "like this" against what a fan
bought next (`ml/research/FINDINGS.md` N21, W25): today's walk finds 5.26 in a hundred from one seed; the walk fused
with the asking fan's taste finds 7.86; the candidate model alone finds about half of what the walk finds. The
person on that (D26): "I'm leaning on shipping two versions: 1. just the model, even considering the worst results,
to see how it 'feels' in prod. because there might be a divergence between what we want this feature to be vs. what
the label says 2. the existing walk sorted by the model, or just today's walk. so I can compare the best label
accuracy vs. feel". What the fan bought next is not the same thing as "like this", and only listening can say
which engine is.

## Decided by the person, 2026-12-02

1. A list is made when it is asked for, every time; nothing of a result is kept.
2. The web keeps links to the last 20 requests made on that browser, in the Like this tab: a title and a time. The
   phone keeps the same under Home. Opening a link asks the server again.
3. Any number of lists can be open at once, on the web and on the phone, without colliding.
4. Like this works on a track and on an album.
5. More than one engine ships, to be compared by feel: today's walk, the walk with the asking fan's taste, and the
   model alone. The model alone is a search for the nearest albums in an index the night builds, not a scan in the
   server's memory.
6. The server's stores stay SQLite and files ("sqlite it is").
7. **The browser's own walk goes, and the browser's graph and its collection pass with it** ("Remove all three"): a
   device that is not connected has no Like this, and the recommendations read nothing from Bandcamp in the
   background any more.
8. **Two switches, not one of three** ("can it be two separate toggles? (today vs. model), (default vs. model
   sort)"): which engine made the list, and how it is ordered: the engine's order, the fan's taste alone, or the
   two blended ("Offer both"), so the three can be compared by ear.
9. Thumbs up and down are a spec of their own, after the engines have been listened to.
10. A list lives in the feed's Like this tab, at its own address, as now.

## What

### Slice A: a list a request, and the links (no dependency on 025)

- **AC-1 Nothing of a result is kept.** A Like this list lives in the page or the screen that asked for it. A reload,
  a return to the tab or reopening a link asks the server again. The lists the extension kept before this spec are
  removed on the first run after it, with their store.
- **AC-2 A list has an address (web).** The feed's address with the seed in its fragment, as More like this links
  already are. Two browser tabs on two seeds are two lists; neither changes the other, and a press in one never
  redraws the other.
- **AC-3 The last 20, web.** With no seed chosen, the Like this tab shows the last 20 requests made in this browser,
  newest first: the seed's title and artist as the answer named them, and when. Each is a link to that list's
  address. Asking for a seed already listed moves it to the top. One press clears the list. It is kept on the
  device only and is never sent.
- **AC-4 The last ones, phone.** Home gains a row, Like this, opening a screen of the same links (the last 20 made on
  the phone). Opening one opens its list screen and asks again. Each list is its own screen on the back stack:
  opening a second from inside the first keeps the first under it.
- **AC-5 A track or an album.** Every entry point 020 names (More like this on a card, the pasted link, the phone's
  long press, the player's sheet, a shared link) works from a track and from an album. A track that belongs to an
  album is asked as its album, and the heading says so ("Like the album <title>").
- **AC-6 What is unchanged.** The seed's lookup, the thin-seed read (one buyer list on the press), the limits, the
  server's silence about what was asked (020 AC-7), taking out what the person owns or hid on the device, and Not
  for me.
- **AC-6a The browser's walk leaves.** "Use this browser instead" and every line that offers it go; with the server
  away the list says so with Try again. The model that walked in the browser, the graph store and the collection
  pass (the background reading of buyer lists and fan pages, its rail lines, its scheduler lane and its rate-limit
  notes) are removed in every build, and what the device had stored for them is deleted on the first run after.
  A device that is not connected sees no Like this tab and no More like this.

### Slice B: two switches (after 025)

- **AC-7 The engine.** A list's page carries a switch of two, each asking the server again for the same seed:
  **Fans also bought**, today's walk (020), and **Sounds alike**, the albums nearest the seed in the candidate
  model, whoever asks.
- **AC-8 The order.** The rail's Order group on the Like this tab (026 AC-8), three choices (the person,
  2026-12-02: "Offer both"): **List order**, the engine's own; **Blended**, the engine's order and the fan's taste
  fused by rank, so an album must be close to the seed and fit the fan to lead; **Your taste**, the fan's taste
  alone, as on every other list. Each works on either engine, over the whole answer (up to 500) before the device
  cuts it to what it shows, and asks the engine nothing again. Blended has no reverse; Your taste reverses as
  everywhere.
- **AC-9 The defaults** are Fans also bought in List order: today's list, until the person presses. Each switch's
  choice is remembered a device, not a seed.
- **AC-10 A play says which of the six listed it**: the list's origin carries one number an engine and order, so
  the listen log can be read by them. A link in the last 20 carries neither.
- **AC-11 When Sounds alike cannot answer** (the seed is not in the model, the night built no index): the switch
  stays, the list says which in a sentence that is true for the case, and the walk's list stays under it. When Your
  taste cannot (026's states), the list keeps the engine's order and says so. Fans also bought in List order never
  depends on 025.
- **AC-12 The model's index is the night's.** The night builds it; the server opens it read-only, as it opens the
  Like index. No model and no Python runs when a device asks.

## States

- **No seed, nothing asked yet:** 019's line, "Paste a link to find music like it."
- **No seed, links:** the last 20 (AC-3).
- **Asking:** "Finding similar…" in the column, the switch drawn and not pressable.
- **The server's refusals:** 020 AC-14's sentences, unchanged.
- **Opened from a link whose seed the server no longer knows:** "Not enough fans who bought this are in Bandpass's
  data yet.", and the link stays.
- **An engine or the order cannot answer:** AC-11.

## Switch-off story

Recommendations off: no Like this tab, no More like this, no Home row; the links stay stored and return with the
switch. Bandpass off: every page is Bandcamp's. Clearing the links removes them. Disconnect and Forget remove them
with everything else the device kept for the server.

## Out of scope

- **A thumbs up and down** in the players (D17's other half): a spec of its own, after (decision 9).
- **How the taste score is asked for and kept**: 026.
- **The night's side** of the vectors and the index: 025.
- **A list from more than one seed** beyond 020's artist and label sets.

## What the orders measured (the walk, by what the fan bought next in a hundred)

The walk's own order 5.27; its first 500 by taste alone 6.86; blended 7.86
(`ml/research/v2-models/s1-like-this/summary-s1b.json`). Not measured on the model-alone engine.
