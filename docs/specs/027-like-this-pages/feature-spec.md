# 027 Like this: a list a request, links to the last ones, and two switches, feature spec

Status: drafted and clarified 2026-12-02 (the person's answers, quoted below), reviewed the same day by the project
lead, UX, host page and security, and revised (what changed is at the end). Product-level; no impl-spec yet. Builds
on 019 (the tab, its field and cards), 020 (the server's answer, the phone's entry points), 021 (the phone's list
screen) and 026 (the taste scores and the Order group on the Like this tab). Slices 0 and A need nothing from 025;
B needs its vectors; C needs a decision 025 has not made yet. The plan it comes from is
`docs/tech/recs-serving-plan.md`.

## Why

Like this keeps its lists: ten on the web, a seed each, shown again as they were; the last one on the phone. The
person wants the opposite (2026-12-02): "I want the list to regenerate each time anyway (on mobile too) so this is
just the title of the track and time. we call the API again each time for it", "I should be able to have as many of
those open as I want at any point on web and phone. they shouldn't collide", and on the phone "a new page to see the
history of the user's like-this results in home".

And the engine is about to have a rival, and its order two. Measured on what a fan bought next, in a hundred, from
one seed (`ml/research/v2-models/s1-like-this/`): today's walk 5.27; the walk's first 500 sorted by the asking fan's
taste 6.86; the walk's order and that taste blended 7.86; the candidate model alone about half the walk. The person
on that: "I'm leaning on shipping two versions: 1. just the model, even considering the worst results, to see how it
'feels' in prod. because there might be a divergence between what we want this feature to be vs. what the label
says". What a fan bought next is not the same thing as "like this", and only listening can say which is.

## Decided by the person, 2026-12-02

1. A list is made when it is asked for, every time; nothing of a result is kept.
2. The web keeps links to the last 20 requests made on that browser, in the Like this tab: a title and a time. The
   phone keeps the same under Home. Opening a link asks the server again.
3. Any number of lists can be open at once, on the web and on the phone, without colliding.
4. Like this works on a track and on an album.
5. The model alone ships beside today's walk, to be compared by feel; it is a search in an index the night builds.
6. The server's stores stay SQLite and files ("sqlite it is").
7. **The browser's own walk goes, and the browser's graph and its collection pass with it** ("Remove all three").
8. **Two switches** ("can it be two separate toggles? (today vs. model), (default vs. model sort)"): the engine, and
   the order; and the order offers both ways of using taste ("Offer both"): blended with the engine's order, and
   taste alone.
9. Thumbs up and down are a spec of their own, after the engines have been listened to.
10. A list lives in the feed's Like this tab, at its own address, as now.
11. **The store build:** "remove everything, we're not going to support the existing store build anymore. the next
    store build is probably server enabled". Like this leaves it with the walk; no build keeps the browser's side.
12. The model's engine is named **Nearby albums**.

## What

### Slice 0: the browser's side leaves (ships alone, first)

- **AC-1 What goes, in every build.** "Use this browser instead" and every line that offers it; the one-seed walk and
  what only it uses (the model's worker and its relay in the offscreen page); the collection pass, its driver, its
  progress lines in the popup, the Exploration setting on the options page and the list of engaged items it reads;
  the graph's records of fans, items, fetches and follows, and every writer of them (the collection tab's read
  among them, which keeps reading and stops writing there).
- **AC-2 What stays, named because it sits beside what goes.** **The listen log**, which lives in the same database
  as the graph and feeds the plays sync, the heard record and the metrics page: the database stays open for it, and
  not one play is lost. The buyer-list read and its store (cards everywhere, and the thin-seed read). The band store
  and the discography call under its daily cap (an artist or a label as a seed). The search lookup. The collection
  tab's own read (013). The scheduler, its budget and backoff. The feed's Fans like you order and the ranking it
  uses, until 026 removes them on its own bar. The list's variety rule (three a band, three a label a page). The
  offscreen page, which keeps playing audio and does nothing else.
- **AC-3 The cleanup runs once, in the worker,** marked done only when it finished, tried again at the next start if
  it did not: the four kinds of record above are emptied, the pass's cursor and lease cleared. It is one-way: no
  build after this one rebuilds the graph.
- **AC-4 Not connected, there is no Like this:** no tab, and no More like this on any card (the feed's stories, For
  you and Like this cards, and the wishlist, collection, fan, band and discover grids). With the server away, a
  list says so with Try again. A browser that disconnects mid-visit keeps the tab and the list it has drawn until
  the next page load, with one line, "Like this needs the Bandpass server."; the tab row is drawn at once from the
  last known connection and corrected quietly.
- **AC-5 For you's cards** that the answer gave no words for fall back to the release cache, inside the existing cap
  of calls a page; nothing else of For you changes.

### Slice A: a list a request, and the links

- **AC-6 Nothing of a result is written to the device.** A list lives in the page that asked for it. A reload or
  opening a link asks the server again. Switching to another rail tab and back redraws what the page holds and asks
  nobody. The worker may hold an answer in its memory while it is awake, so a Back moments later draws at once;
  nothing reaches storage, and a worker that slept asks again. The lists kept before this spec are removed with
  their store.
- **AC-7 A list has an address the extension wrote.** The feed's address with a short random id in its fragment; the
  id names a record on this device (below). **A fragment this device did not write asks nothing** and draws the
  links view: a crafted or mailed link cannot make the person's browser ask the server, read Bandcamp, or add to
  the links. No title, artist or pasted address is ever written into the page's address. Back leaves the feed, as
  it does today.
- **AC-8 A load never calls Bandcamp for the list.** Opening a link, a reload and a restored tab ask the Bandpass
  server only. The record holds what the press resolved (the seed's ids; an artist's or a label's release ids), so
  nothing is looked up again. If the server says the seed is thin and the buyer list is not already cached, the
  list says "This one is new to Bandpass." with one button, **Read who bought it**: only a press reads Bandcamp.
  Worst case on Bandcamp for a press is 020's, unchanged (three search calls, one discography call, three buyer
  lists); for a load, none. Cards load their tracks and supporters as every card does, under the page's cap.
- **AC-9 Two lists are two lists.** Two browser tabs on two seeds do not change each other; a tab showing a list
  ignores changes to the links. Asks from one browser go one at a time, and never hold up the logging of a play. **The server allows three asks in flight a
  fan** (020 AC-7a allowed one), so the web and the phone, or two tabs restored together, do not refuse each other;
  the 30 a minute stands.
- **AC-10 The links, web.** With no seed chosen, the content column (where "Paste a link to find music like it."
  stands) shows the last 20 requests made in this browser by this fan, newest first: the seed's title and artist
  **as the server's answer names them** (the answer gains the seed's own words, from its index; an artist's or a
  label's name is the device's own lookup's; text a fragment supplied is never stored), and when ("5 h ago", the kit's own form). A row opens that list in a new tab,
  as More like this does. Asking for a seed already listed moves it to the top. The view's head reads "Recent: 12 ·
  Clear", with Undo after the press. Reset on a list returns to this view. Kept on the device only, under the
  recommendations' never-synced keys; Forget removes them, Disconnect and Recommendations off leave them.
- **AC-11 The links, phone.** Home gains a row under Following, **Recent lists**, drawn only when there is one and a
  token; it opens a screen of the same links (the last 20 made on the phone). Opening one opens its list screen and
  asks again. Each list is its own screen on the back stack, with its own scroll position and its own heading
  taking focus on arrival; Back to a list under it asks again and returns to where it was scrolled.
- **AC-12 A track or an album.** Every entry point 020 names works from a track and from an album. The server folds a
  track into its album where it knows the album, and the heading uses the answer's own words for what was answered
  ("Like the album <title>").
- **AC-13 Unchanged:** the limits a press (AC-8), the server's silence about what was asked (020 AC-7), taking out
  what the person owns or hid on the device, Not for me, the cards.

### Slice B: the order (after 026's scores and 025's vectors)

- **AC-14 Three orders,** in the rail's Order group on the Like this tab (026 AC-8): **List order**, the engine's
  own; **Blended**, the engine's order and the fan's taste fused by rank, read aloud as "Blended, the list and your
  taste together", with no reverse; **Your taste**, taste alone, reversing as everywhere. The order is applied to
  the whole answer (up to 500) before the variety rule and the cut to what is shown, where the answer is held; it
  asks the engine nothing again and the taste scores once an answer.
- **AC-15 Pressing an order keeps the list drawn.** The mark stays on the order the list is in, the row says "Sorting
  by your taste…", and the list re-orders when the scores land, announced with 026's line ("Sorted by your taste,
  412 of 500 scored"). An order that cannot answer (026's states) leaves the list as it was and says so once.

### Slice C: the second engine (after 025 decides where the vectors live)

- **AC-16 The engine switch,** in the rail under the field, headed **Similar by**: **Fans also bought**, today's walk,
  and **Nearby albums**, the albums nearest the seed in the candidate model, whoever asks. Drawn as the rail's
  chips, so it does not read as three more orders. A press asks the server again for the same seed: the column
  says "Finding similar…", both groups wait, the list is replaced when the answer lands, and it is announced.
- **AC-17 Defaults and memory.** Fans also bought in List order. Each choice is remembered a device, not a seed
  (the order's from slice B on). A
  remembered engine or order that cannot answer draws the default and says so once, not on every press.
- **AC-18 When Nearby albums cannot answer** (the seed is not in the model, the night built no index): the mark
  stays on the engine whose list is drawn, the sentence sits under the switch, and that list stays.
- **AC-19 The ask names its engine** as one of two fixed words in the body; an ask with none is today's walk, so an
  older device keeps working; anything else is refused whole, naming the field. The server logs the engine's word
  and nothing of the seed. The new engine counts against the same limits as the walk and has no looser one.
- **AC-20 The index is the night's,** read by the server as data, read-only. It holds albums only, and only those
  with a title that no fan's page marks private or hidden; no fan's vector is read by this engine. An ask is not a
  scan of every album: its work and the memory it holds resident are bounded and stated in the impl-spec, and it
  never stops the server answering a sync. **Settled by 025 AC-7 (2026-12-03):** a lookup, not a search. Each week
  the hundred albums nearest every album with five or more buyers are written beside the vectors, in order, with
  no score; an ask reads one row a seed (an artist's or a label's releases, twenty at most, are that many rows fused
  by rank: the lead, 2026-12-03, so that an artist or a label can answer). A seed with no row cannot answer (AC-18). The rule on flagged purchases is 025's
  decision 12: they are used like any other, and the file names albums, never who bought them.

### Plays, and the design log

- **AC-21 A play says which engine and order listed it:** `like@027.1` to `.6`, composed on the device; the stored
  link holds neither, and a play from a reopened list carries the ones in force. The origin names no seed. The
  server's own ranking version stays in the answer and leaves the play's origin.
- **AC-22 One entry in `design/decisions.md` a slice,** with Design system impact: the links view; the Similar by
  group; an order that does not reverse; a group that waits; the line under a group; "Use this browser instead"
  leaving the Like this controls; More like this leaving cards while not connected; the phone's row and screen.
  Both rail groups get 44 px targets and one tab stop each with arrow keys.

## States

- **No seed, no links:** 019's line, "Paste a link to find music like it."
- **No seed, links:** AC-10.
- **A fragment this device did not write, or a link cleared since:** the links view; nothing is asked.
- **Asking (a press, a load, an engine press):** "Finding similar…" in the column.
- **Ordering:** AC-15; the list stays.
- **Thin seed on a load:** AC-8's line and button.
- **The server's refusals:** 020 AC-14's sentences, each with Try again in place of "Use this browser instead".
- **A seed the server no longer knows:** "Not enough fans who bought this are in Bandpass's data yet."; the link stays.
- **An engine cannot answer:** AC-18.

## Switch-off story

Recommendations off: no Like this tab, no More like this, no Home row; the links stay stored and return with the
switch. Not connected: AC-4. Bandpass off: every page is Bandcamp's. Forget removes the links with everything else.
**What is lost and accepted** (BP-7, a SHOULD, flagged): Like this no longer works with the Bandpass server away
or on a build that cannot reach it; the person chose that ("Remove all three", and decision 11).

## Supersedes

019 AC-8, AC-12, AC-16 and AC-17 (the browser's walk, its reads, the kept list, "nothing about the seed leaves the
device"); 014's lead track by its buyers on a Like this card (the walk was its only source); 020 AC-7a's one ask
in flight, AC-12, AC-14's button, AC-18's browser lines, AC-19, AC-21 and AC-26's kept
list; 023's open C1 (the person cards' dead code), which slice 0 sweeps. Each gets a status line when its slice
lands.

## Out of scope

Thumbs (decision 9). How the taste score is asked for (026). The night's side of the vectors and the index (025).
Seeds beyond 020's. The store build's return, which is the person's later update.

## Constitution gate (2026-12-02, against `docs/constitution/principles.md` read whole)

- **DEV-1** compliant: slice 0 is deletion; A stores twenty small records and nothing else; B adds no route.
- **DEV-2** compliant: the superseded lines are named.
- **DEV-3** compliant since 2026-12-03: slice C reads a table the weekly job writes (025 AC-7).
- **QUAL-1, QUAL-3** compliant: every AC is testable; tasks name the tests.
- **QUAL-4** open by design: scenarios come with the impl-spec, a live pass a slice.
- **SEC-1** compliant: the answer's words are bounded, checked and drawn as text; a fragment is an id looked up, never
  text drawn.
- **SEC-2** compliant: the fan is the token's.
- **BP-1** compliant: nothing new on Bandcamp's page but the links view in our own column.
- **Background work:** removed (the pass). A load makes no Bandcamp call (AC-8); a press is the person's.
- **BP-3** compliant: seed ids and, on a press for a thin seed, public buyer ids, as 020; nothing of the session.
- **BP-4** compliant: no new selector or endpoint; the adapters that stay are named in AC-2.
- **BP-5** compliant: nothing added; the offscreen page's stated reason loses the model's worker.
- **BP-6** compliant: the server logs an engine's word; the origin is a code; no title enters an address.
- **BP-7 (SHOULD) flagged:** above, the person's decision.
- **BP-8** compliant: nothing has to outlive the worker.
- **BP-9** compliant: AC-22.

`GATE: PASS` for slices 0, A and B, and for C since 025 AC-7 answered AC-20 with a lookup (no index, no extension:
DEV-3 is met). C's impl-spec is still to write, after 025's.

## What the reviews changed (2026-12-02)

Checked against the code before taking: the listen log shares the graph's database (all four reviewers' largest
point: "delete the graph" would have lost every play not yet synced), so the removal names records, keeps the
database, and is a slice of its own; a load would have fired a Bandcamp read at press priority, past the budget and
a backoff (host page), so a load never calls Bandcamp; a fragment is an id this device wrote, which closes forced
asks, a chosen buyer-list read and titles in the address in one rule (security, lead); three asks in flight (all
four: one in flight refuses the many lists the person asked for); the seed's words from the server's answer, since
the answer has none today (security); the order applied before the variety rule and the cut, where the answer is
held (lead); the cheap half (orders) split from the dear one (the index), which waits on 025 (lead); each switch's
home, control, waiting state, announcement and failure line, the links view's place and its Clear with a count and
Undo, the phone's row named for what it is and its back stack (UX); what the removal must not take (host page).

Not taken: keeping an answer in the worker until the night changes (lead): it is held only while the worker is
awake, which is the person's "nothing kept" with a Back that does not blink. A row of the links opening in place
(UX, host page offered both): it opens a new tab, More like this's own way, since many open at once is the point;
the live pass says if that grates. The origin keeping the server's ranking version (lead): six codes under this
spec's number are plainer to read in the log.
