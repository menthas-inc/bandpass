# 032 Scene radio on the phone, feature spec

## Why

Spec 031 put a named atlas of scenes in production: 1,389 scenes, each with a name, a sentence and search words, and
each fan's own top scenes worked out every night. The person asked for the first use of it (2026-12-06): "create the
radio functionality on the android. a search box to find the radio, partial match between words without order, e.g.
"detroit house groove". with my genre radios up to and marked as my top (shaded bg?)". Home has held a Radio tile
marked "warming up" since spec 030; this spec makes it real.

## What

- **Home's Radio tile opens Radio.** While the phone is connected to the Bandpass server, the tile is live and opens
  the Radio screen. Without a connection it stays as it is today, saying why.
- **The Radio screen** has a search box at the top. With the box empty it lists the person's own scenes, the ones
  the night worked out for them, most of theirs first, each with how many of their albums sit there.
- **Search matches partial words in any order.** Every word typed must be the start of a word in the scene's name,
  sentence or search words, in any order: "detroit house groove" finds the scene holding those three words, and so does
  "groo detr hou" while it is being typed. Results update as the person types, with no button to press.
- **The person's own scenes come first, under their own label.** In the empty list and among search results, the person's own
  scenes come before every other scene, under "Your scenes", with how many of their albums are there. Other
  scenes follow under "More scenes" (2026-12-06: a shade on every own row read as every row active), scenes named after one label or one artist and catch-alls last.
- **A scene is a radio.** Each scene row has Play: a press plays the scene's albums, up to 200 of its most bought,
  shuffled, each from its lead track. A press on the row itself opens the scene's list, the same list screen For you
  and Like this use (its filters, its hearts, Play from any row, Not for me), under the scene's name and sentence.
- **What a radio plays.** An album the person put in Not for me is never played or listed. Albums the person owns
  or wishes for stay in: a radio plays the scene, and Unheard only is there for discovery. Play puts owned albums after
  the rest. The pool is the scene's 200 most bought, the same until the week's placement changes it.
- **Plays say where they came from.** A play started from a scene is logged as coming from scene radio, as plays from
  For you and Like this are.

## States

- **Not connected:** the Home tile says "Not connected" and does not open; the Radio screen is never reached.
- **No atlas yet** (the server has none in service): the screen says "Scenes are being built. They arrive after the
  next night." and the search box is disabled.
- **The person has no scenes of their own yet** (no file, or none from their purchases): the empty list says so in
  one line, and search still works.
- **Nothing matches:** "No scene matches “…”".
- **The server does not answer:** "Couldn't load scenes" with Retry; whatever was already shown stays.
- **The token was refused:** the Sync section's line, "Not connected. That token no longer works."
- **A scene with no albums to play** (every card gone or hidden): its list says so, and Play on its row plays nothing
  and says why.
- **Loading:** the search box is drawn at once; the scenes fill in as they arrive.

## Acceptance criteria

- AC-1 Connected, Home's Radio tile opens the Radio screen; not connected, it reads "Not connected" and does nothing.
- AC-2 With the box empty, the Radio screen lists the person's own scenes in the night's order under "Your scenes",
  each with its count of the person's albums.
- AC-3 A query matches a scene when every one of its words (lowercased, split on anything that is not a letter or a
  digit) is the start of some word in the scene's name, sentence or search words, in any order. "detroit house groove"
  and "groo detr hou" both match a scene whose words hold detroit, house and groove; "detroit techno" does not match a
  scene with no word starting "techno".
- AC-4 Results put the person's own matching scenes first (under their label), then other scenes: those whose name or search words
  hold every query word before those matched only through their sentence, then ordinary scenes before one-label,
  one-artist and catch-all ones, then the larger scene first. A scene flagged not-a-scene never appears. At most 50
  results.
- AC-5 Results follow the box as it is typed, with no server call per keystroke.
- AC-6 Play on a scene plays up to 200 of its albums, shuffled with the ones the person owns after the rest, each from
  its lead track, none of them in Not for me. While a scene plays, its row says so and its button pauses.
- AC-7 A press on a scene row opens its list under the scene's name and its sentence, in the scene's own order (most
  bought first), with the list screen's usual filters and actions; Play on a row there plays from that row on.
- AC-7b (2026-12-06) The scene list's sheet orders those same rows, on the phone: Most supporters (the server's order),
  Newest (release date, undated last), Random (a new shuffle each press). Nothing is sorted ahead on the server.
- AC-8 Every play started from a scene, from the Radio screen or from its list, is logged with the origin `scene@032`.
- AC-9 Each state above shows its own line: not connected, no atlas yet, no scenes of your own, nothing matches, the
  server did not answer (with Retry), a scene with nothing to play.
- AC-10 Nothing typed in the box leaves the phone. The phone fetches the scene index at most once per Radio open, and
  does not fetch it again while its copy is current.

## Switch-off story

Disconnecting the server under Sync (or a build with no server) puts the Home tile back to "Not connected". Nothing of
the radio is stored beyond the scene index cached in memory, which goes with the process. Nothing on the host site
changes: the radio plays through the phone's existing player.

## Out of scope

- A scene filter on the lists (feed, fan pages, Like this): the next spec, which will reuse the scene index.
- The web extension's radio.
- Endless radio (fetching more when 200 run out), and a radio of several scenes at once.
- Saving a scene as a favourite. The person's own scenes come from their purchases each night.
