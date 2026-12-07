# 033 A scene filter on every list, feature spec

Status: drafted 2026-12-06 from the person's ask, carried by the session that built 031 and 032; clarified the same
day (the person's four answers, below); reviewed the same day by the project lead, UX, host page and security, and
revised (what changed is at the end).

## Why

Spec 031 put a named atlas of scenes in service and works out each fan's own scenes every night, about twenty of them,
each with how many of the fan's albums sit there. Spec 032 made them a radio on the phone. The person asked for the
other half earlier: "a scene filter to every list (feed, fan pages including others', Like this, …), web and phone".
A list of sixty albums from a feed, a fan's page or a band's catalogue mixes everything the person digs in; a scene
filter keeps the part of it in the scenes they choose.

The server already answers where an album sits in the asking fan's own scenes (031, `POST /scenes/album`), so the
clients only ask, draw the scenes, and keep or hide.

## Decided by the person, 2026-12-06

1. **Asked on arrival, every list**, other fans' pages included: "On arrival, every list" (offered against "on the
   first scene press", with "each list's ids go to the server on every load while connected, other fans' pages
   included" in its description). BP-3 allowed only the ids of a list the person *asks* Bandpass to work on; asked
   to amend it, the person removed its list of what may reach the server and kept the rule that the session never does
   ("Remove (b), keep (a)", 2026-12-06; `docs/constitution/principles.md`). The ask still carries the sorted keys and
   nothing else of the list (security review). It **supersedes 026's "require a press" on another fan's collection for this ask only**:
   026's Your taste still asks only on its press, since a sort moves the grid and a filter's counts cannot be shown
   without the answer.
2. **A "Not in your scenes" choice** for the albums under none of the person's scenes.
3. **Several scenes at once**: an album in any chosen scene stays.
4. **Not on discover** for now.

## What

### The filter

- **AC-1 The person's own scenes.** Each list below offers, under the head **Your scenes**, the person's own scenes
  (the night's cut) that hold at least one of the list's albums, largest count first, each by its name and how many
  of the list's albums sit there, then **Not in your scenes** with its count. Each is a toggle (a checkbox to
  assistive technology, its count in its name: "Hypnotic groove techno, 18 albums"), with a 44 px hit on the web and
  48 dp on the phone. On the web: in the feed's rail, the rail's own checkbox rows, one a line, a long name cut with
  an ellipsis and whole in its tooltip; in a fan's or a band's row, the row's own filter toggles. On the phone: the
  list's chip row or a "Your scenes" section of its sheet, applied at once.
- **AC-2 At most eight drawn.** The eight with the largest counts are drawn, plus any that is on, then **More scenes
  (12)**, which draws the rest in place. Not in your scenes is always drawn.
- **AC-3 Several at once.** With none on, the list is whole. With any on, the list keeps an album that falls under any
  chosen scene, or under none of the person's scenes when Not in your scenes is on. It combines with the list's other
  filters (each must keep an album) and leaves the list's order alone. **None** in the head turns every one off; it
  is drawn while any is on.
- **AC-4 Which key an album is asked by.** An album by its own id. A track sold on its own by its own id. A track
  that belongs to an album by its album's id where the list knows the album, else by its own. The same rule as 026's
  `tasteKey`.
- **AC-5 What falls under none.** An album the atlas has not placed yet, one it does not know, and one placed outside
  every scene of the person's: Not in your scenes keeps them. A track asked by its own id and answered under none may
  be a track of an album the list could not name (a band's page, a fan's grid): it is kept whatever is on and counted
  nowhere, so the filter never hides what it cannot place.
- **AC-6 Asked on arrival, coalesced.** While the device is connected (and, on the web, Recommendations is on), a
  list's keys are asked about as the list loads. What it gains (the feed's next page, a collection read further) is
  gathered for a second and asked in one go, up to 2,000 keys an ask. A key already asked this night is answered
  from what came back and not asked again. The keys go sorted, with nothing else of the list.
- **AC-7 Where the group stands while asking.** The head and one line's height are kept from the moment the first
  ask goes out, so the group's arrival moves nothing under a press; the group is last in the rail's filters block and
  on its own last line of a row. Once drawn, a scene keeps its place for the visit: one that the list gains is added
  at the end of the eight, and one whose count falls to zero is drawn with zero until the list is changed.
- **AC-8 Counts follow the list.** A scene's count is how many of the list's albums (as loaded so far) fall under it,
  before the other filters. When every album falls under none, the group is not drawn.
- **AC-9 The status says what is kept.** While any is on, the list's status line gains one clause: "18 of 60 in
  Hypnotic groove techno", "24 of 60 in 3 scenes", "9 of 60 not in your scenes", "27 of 60 in 3 scenes, or none of
  yours". The polite region says the same after a press.
- **AC-10 One night a visit.** The first answer's night holds for the visit: an answer from another night is set
  aside and the group stays as it is until the list is loaded again.
- **AC-11 Not kept.** A choice stays on while the list is on screen. A new page, a reload, or a list changed for
  another (a new Like this seed, another fan, another tab of the rail) starts with none on. Nothing of it is stored;
  what the server said is held in memory only.
- **AC-12 Plays and marks are untouched.** The filter hides cards; it marks nothing heard, moves nothing and changes
  no play's origin. A play started from a filtered list plays the albums the list shows.

### Where (three slices, each ships alone)

- **AC-13 Slice A, the feed's rail.** The feed, For you and Like this tabs. A toggle applies at once, as the filters
  there do, and never sets Rebuild feed.
- **AC-14 Slice B, the web's rows.** A fan's collection and wishlist tabs, the person's own and any other fan's, in
  the row above the grid (013, 026), with Bandpass's own grid in Bandcamp's place while one is on, as a filter there
  does today; the counts are over what is read, and a scene choice never starts a read of its own (a whole
  collection is read only as 013 already reads it). A band's or a label's page, in its row (011, 026), hiding the grid's
  own cards in place, marked as Bandpass's so the page's own reading of the grid still sees them, and showing them
  again exactly; the cards that move up load their art.
- **AC-15 Slice C, the phone.** The feed's and For you's and Like this's sheets; the chip rows of Owned, Wishlist,
  another fan's page and a band's screen.

## States

- **Not connected, a build with no server, or Recommendations off on the web:** nothing is drawn and nothing is
  asked. A refused token goes through the sync's own standing (023 AC-11) and nothing is asked until it clears.
- **No scenes of your own yet, or no atlas in service:** nothing is drawn.
- **Asking, the first time:** the head with one empty line (AC-7); the list is whole.
- **The server did not answer** (no answer, busy, too many asks): the group stays as it was; a list with some on
  keeps filtering by what it knows, and a key it has no answer for is kept, never hidden for want of an answer (BP-1).
  Nothing is retried on its own; the list's next growth or the next load asks again.
- **Nothing kept:** the list's own empty line, "Nothing here in the scenes you chose.", with **Show all**.
- **Bandcamp changed** (a grid or a row's anchor the adapter no longer finds): the row is not drawn and the page is
  Bandcamp's, as 013 and 026 already handle it.

## Switch-off story

None, or turning each one off, gives the whole list back. With the sync disconnected, or Recommendations off on the
web, nothing is drawn and nothing is asked. With Bandpass off the rows are gone and every page is Bandcamp's. A
failure while asking keeps every album.

## Out of scope

- **Discover** (decision 4), and the scene radio's own list on the phone (it is one scene already).
- **Scenes other than the person's own**, or a search among all scenes.
- **A scene drawn on a card**, or a reason.
- **The atlas, the cut and placement:** 031. **A daily key cap on `/scenes/album`** (the lead's review): the impl-spec
  says why not now.
- **The store build:** it does not reach the server.

## What the reviews changed (2026-12-06)

Taken: BP-3 put to the person, who removed its list of what may reach the server (the security review's narrower
wording was offered and declined); the gate on connected and Recommendations on kept as a rule of this feature; the 026
supersession said, not left implied (lead); the key rule (lead); growth coalesced into asks of up to 2,000 (lead,
security); one night a visit and no group when everything is under none (lead); positions that never move under a
press, the space kept while asking (lead, UX); the rail's checkbox rows in place of chips, eight drawn and More
scenes, the head "Your scenes" with None, the count in each toggle's name, the status as a clause, 44 px and 48 dp
hits (UX); keys sent sorted with nothing else of the list, nothing retried on its own, the answer held in memory only
(security); three slices (lead); band cards hidden under our own marker so the adapter still counts them, a scene
  choice that starts no collection read, a track the list cannot name the album of always kept (host page).

Not taken: a per-day key cap on the server (lead): `/scenes/album` is a point read a key, already bounded by the
fan's 60 writes a minute and 2,000 keys an ask, and the client holds every answer for the night; a server change would
need its own deploy for a cost nobody has seen. Its trigger is in the impl-spec. Slicing to the feed alone and parking
the rest (lead): the person asked for every list; the three slices ship alone, in order.
