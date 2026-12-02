# 026 Sort by your taste, feature spec

Status: draft 2026-12-02, clarified with the person the same day (four answers, below). Not reviewed, not built. It depends on 025 (the new night), which makes
the vectors this sort reads; the plan both come from is `docs/tech/recs-serving-plan.md`.

## Why

Bandpass has three personal orders today, each with its own engine and its own reach. **Fans like you** on the feed
is a walk in the browser over the buyer lists the collection pass has read. **Your scenes** on a fan's collection
and on a band's or a label's page sorts by a file the night builds from scene communities, and exists in the
development build only. The phone has neither. None of them can sort discover, a wishlist or a Like this list.

The research's candidate model gives every fan a vector and every album a vector, and one against the other puts
what the fan buys next above the rest of a list three times in four: 0.77 inside another buyer's page or a label's
catalogue, against 0.50 to 0.71 for popularity and 0.68 to 0.72 for the list's own newest-first order
(`ml/research/FINDINGS.md` W24). It has an answer for every album sold before the night's cutoff, whoever's page
it is on. So one order, **Your taste**, can stand on every list of albums, on the web and on the phone, with one
engine behind it.

## Decided by the person, 2026-12-02

1. Sort by your taste is the candidate model's score, not the ranker's ("sounds good"): the ranker's inputs exist
   only for the night's own candidates.
2. It replaces Fans like you.
3. The album ids of the list being sorted go to the Bandpass server and scores come back ("Ids to the server").
4. It is something the person turns on and off, on any list, a Like this list included.
5. The store build is out of this: it does not reach the server, and the person updates that build later.

At the clarify step, the same day:

6. Your taste **replaces Your scenes** as an order: "replace it, your scenes is going to change. I want to look into
   the model, how it's labeled and how it's presented later (radios also). for now you can replace it." So the
   order goes; the scenes themselves, their nightly file and its route are left as they are for that later work.
7. A new row on **all three** surfaces that have none: a fan's wishlist tab, discover, and a Like this list.
8. **Both ways**, as every other order.
9. **Not on For you.**

## What

- **AC-1 One order, by one name.** Every surface below offers an order named **Your taste** among its orders. Choosing
  it sorts the list's albums by the fan's score, highest first; choosing it again reverses it, as every other order
  does ("Closest to your taste first" / "Furthest from your taste first").
- **AC-2 Where, on the web.** The feed's rail (in the place of Fans like you); a fan's collection tab (in the place
  of Your scenes); a band's or a label's page (in the place of Your scenes, and no longer in the development build
  only); and, where there is no order row today, a row with Bandcamp's order and Your taste: a fan's wishlist tab,
  discover, and a Like this list.
- **AC-3 Where, on the phone.** The feed's orders; the list orders of Owned, Wishlist and a band's screen; and a
  Like this list.
- **AC-4 Not on For you.** The night's list is already in the ranker's order, which holds this score among its
  inputs. It keeps its own order and offers no orders.
- **AC-5 What is scored.** An album by its own score. A track bought on its own (a single) by its own score. A track
  that belongs to an album by its album's score. Anything with no score (an album first sold since the night's
  model was trained that it cannot place, an item the server does not know) sorts after everything scored, in
  either direction, in the list's own order.
- **AC-6 Offered only when it can answer.** The order is offered only while this device is connected to the Bandpass
  server as the signed-in fan with a token that works (023 AC-1's rule). Not connected, a refused token, or a
  build with no server: the order is not in the list of orders, and a stored choice of it draws the list's own
  order and is kept as stored.
- **AC-7 One ask a sort.** Choosing the order asks the server once for the albums the list holds and no more often
  than the list gains albums (the feed's range loading, a grid's next page). Scores are kept on the device until
  the server's next night and asked again only for albums not yet scored.
- **AC-8 When the server does not answer,** the list stays in the order it had, and the order's row says so in the
  surface's own words for a failed order ("Your taste: the server did not answer"). Nothing is hidden and nothing
  is blocked (BP-1). A refused token asks nobody again until the sync clears it (023 AC-11).
- **AC-9 Fans like you and Your scenes leave as orders.** Their rows, their notes on cards (the supporters note's
  "fans like you" reason) and the code that sorts by them are removed in every build. A stored selection of either
  becomes Your taste where it is offered and the list's default order where it is not. The scenes' nightly file and
  the server's route for it stay: what scenes become is the person's later work (decision 6).
- **AC-10 Plays and filters are untouched.** The order moves cards; it marks none heard, hides none, and a play from
  a sorted list keeps the origin its list already has.

## States

- **Asking:** the list in its previous order, the order's row reading "Sorting by your taste…".
- **Sorted:** the surface's own heading for a sorted list ("N of M, sorted by your taste").
- **Some unscored:** sorted, the unscored after; no message.
- **None scored:** the list's own order, "Nothing here has a score yet."
- **Server away / refused / not connected:** AC-8, AC-6.
- **Bandcamp changed** (a grid the adapter no longer finds): the row is not drawn and the page is Bandcamp's (BP-1).

## Switch-off story

Each surface's order row already goes with Bandpass off, and its default order is Bandcamp's own. Your taste is one
more order in rows that exist, or a new row of two orders whose default is Bandcamp's. With Recommendations off, or
not connected, the order is not offered at all. A failure while sorting leaves the list as it was.

## Out of scope

- **The night's side** (the vectors, their file, how fresh the model is): 025.
- **Sorting the tracks inside one album:** a track has no score of its own.
- **For you** (AC-4) and the feed's other orders.
- **The store build.**
- **A score shown on a card.** The order moves cards; it draws no number.
