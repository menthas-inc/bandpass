# Design decisions

Anything with a visual result. Newest at the top, under the date. Technical decisions live in `docs/tech/decisions.md`; if a change is both, it gets an entry in both.

## Format

```markdown
### 2026-09-07 · Per-story controls sit in the actions row, not the footer
**Surface:** Host page (feed)
**Was:** Sketch placed them in the tag footer.
**Is:** They join the buy now / wishlist row, right-aligned.
**Why:** The footer is 12px grey metadata; a control there read as a tag.
**Design system impact:** Update the story-card card in the design system; none to the brand.
```

### 2026-12-18 · Bandpass for Mac: the player's icons larger and further apart
**Surface:** The native Mac app's player (spec 039)
**Was:** Heart 22, cart and the right-hand icons 20, the transport 21 to 22 with 10 points between, the play button 48, the right-hand icons 4 points apart.
**Is:** Heart 26, cart and the right-hand icons (Like this, Add to playlist, Download, Album) 24, volume 23; the transport 25 to 26 with 22 points between and the play button 56; 12 points between the right-hand icons. The "from <source>" line is gone from the player (the tab's own sound mark and Home's Carry on still say where the music comes from).
**Why:** The person, 2026-12-18: the player is taller now and the icons looked small, with room on a Mac for more space; and remove the "from your feed" line.
**Design system impact:** none.

### 2026-12-18 · Bandpass for Mac: small windows, as a "Larger" display gives them
**Surface:** The native Mac app's window (spec 039)
**Was:** Laid out for 1180 points and up, narrower only in the sidebar, panel and cards; at least 940 by 600. At 1024 by 570 (a 13-inch screen at "Larger") the page heads took most of the height, Home's first card filled the view and the player cut the title to three letters.
**Is:** At least 940 by 520. Under 720 points high the page title is 34 (from 46), a hero title 38 (from 52), a section 28 (from 36), with less room over and under the page head, and Home's covers stop at 180 with their names at 30. Under 1180 wide the player's cover is 56, the volume slider 72, the right-hand icons 4 apart, the transport 12 apart and its column 1.2 parts of 3.2 rather than 1.5 of 3.5, so the title has room.
**Why:** The person, 2026-12-18: the app should still look right for someone whose display is set to "Larger".
**Design system impact:** none.

### 2026-12-18 · Bandpass for Mac: heard first on a card, and an owned mark in the select box's place
**Surface:** The native Mac app's cover cards (spec 039)
**Was:** The select box first, the heard mark after it; nothing on the cover said a release was owned.
**Is:** The heard mark is first, so it keeps its place. In the box's place an owned release shows the owned icon on the box's dark square (`MacOwnedMark`); with the mouse on the card, or while anything is selected, the box takes its place.
**Why:** The person, 2026-12-18.
**Design system impact:** none.

### 2026-12-18 · Android: Back and the screen's title on one row
**Surface:** The Android app's screens with a title under Back (Feed, My collection, History, Recent lists, Settings, Following, Fans to follow, Radio, Your radios, a list's heading in For you and Like this)
**Was:** Back on its own row, the title on the next.
**Is:** One row: Back, the title beside it filling the width, the row's other controls (Feed's age and Refresh, a list's Filters) at its end (`BackTitle` in `ui/Common.kt`). A list with its own head (a radio's), a release, a band, a kind and the guest's Radio keep their layout.
**Why:** The person, 2026-12-18: the two rows can be one.
**Design system impact:** none.

### 2026-12-18 · Bandpass for Mac: the scrubber's wave follows the sound, and the other device is a band
**Surface:** The native Mac app's player (spec 039, spec 038)
**Was:** The played part of the scrubber was a fixed sine. "Playing on Pixel 9" and Switch here sat in the player's right corner, in small type. The album card's title was text and named the track.
**Is:**
- **Wave:** while this Mac plays, the wave is built from the sound itself. Each of eight bands of frequency (40 Hz to 16 kHz, from a 2,048-sample FFT of what plays) adds a sine, long for the low bands and short for the high ones, as tall as the band is loud. Paused, it is a line. Reduce Motion, or a Mac acting as a remote, keep the old sine.
- **Other device:** "Playing on Pixel 9" (or "Was playing on…") is a band the width of the window over the player, 48 points high: accent tint, an accent rule on top, the words in 14 medium, Switch here as the main button.
- **Album card:** the title is the album's name and opens the album page; the album's heart and Buy sit beside Close.
**Why:** The person, 2026-12-18. The corner strip was missed, and they asked for a wave that reacts to live audio.
**Design system impact:** none. The iPhone's scrubber is unchanged (the sound is an optional input only the Mac passes).

### 2026-12-18 · Bandpass for Mac: a larger player, the playing album in the corner, and the prototype's missing pieces
**Surface:** The native Mac app (spec 039)
**Was:** The player was 84 points high with a 56 point cover and 38 point Play button. The playing album's tracks were only on its page. No Buy for what plays, no price per track, Shuffle on playlists only, History without orders or filters, and playlists without lengths.
**Is:**
- **Player:** 104 points high, with a 72 point cover, an 18 point title, a 48 point Play button and larger icons. It gains Buy beside the heart and a button that shows or hides the album.
- **Album card:** the playing album's tracks sit in a 320 point card in the bottom right of the page, the playing track marked. A press plays from that track. The card shows while the page keeps 960 points, and not while the Playing pane is open, which lists the same tracks under "On this album" with Buy and Follow.
- **Buying:** each track of an album and of the wishlist's selected item has its own Buy.
- **Lists:** Shuffle (and Play where there was none) heads the feed, For you, Like this, the collection, the wishlist's grid, a fan, an artist and History. History has the orders, chips and Filters of the other lists. New chips: "By artists you follow" (collection, a fan) and "You both have" (another fan's collection). An artist's list has the Release date order.
- **Playlists:** total minutes in the head and each track's length.
- **Album shelves:** a shelf that can't be read says so, with Try again.
**Why:** The person's look at the build beside the prototype, 2026-12-18. The album's shelves had never drawn at all, because their reads hung off an empty Group (a fix, not a design change).
**Design system impact:** none. The card uses the panel's surface, line and radius.

### 2026-12-17 · Bandpass for Mac: Bandcamp's checkout stands over the window
**Surface:** The native Mac app's Check out (spec 039)
**Was:** Check out went to the person's browser, which has a cart of its own.
**Is:** A sheet nearly the window's size with Bandcamp's page as it is. Our part is one bar above it: the page's host on the left, Close on the right. A window the page opens comes on top, and Close or Escape closes that one first.
**Why:** The person's choice. The host is what tells whose page asks for a card.
**Design system impact:** none.

### 2026-12-17 · Bandpass for Mac: every page of the prototype is built, and what differs
**Surface:** The native Mac app (spec 039, on the person's Mac)
**Was:** The feed, albums and artists only.
**Is:** Home, wishlist, cart, collection, playlists, downloads, radio, fans, search, history and settings as drawn. What differs: the map stands still while another app is in front; a long list says "Reading 250" and draws what it has; a note with Undo is wider and stays six seconds; Settings has a line for the calls to Bandcamp with Reset, as the phones do; Radio, For you and Like this have no row until the server is connected.
**Why:** The moving map cost a third of a core behind other windows. A thousand followed artists took half a minute behind an empty page.
**Design system impact:** The note takes a width and a time; the iPhone's is unchanged. No new token.

### 2026-12-17 · Bandpass for Mac: its own playlist sheet, and one for the keys
**Surface:** The native Mac app (spec 039, not installed)
**Was:** Add to playlist was the phone's sheet, which macOS drew with a grey bar and a Close nobody could read.
**Is:** A Mac sheet: title, Done, a name with Create, the playlists in rows. Help has Keyboard shortcuts, one list. An unplayable track's name is the muted colour, not the off one, which read at 3.3 to 1.
**Why:** AC-44: the shortcuts "in the menu bar and in one sheet", and everything read at 4.5 to 1.
**Design system impact:** none.

### 2026-12-17 · Bandpass for Mac: the window, and three places it leaves the prototype
**Surface:** The native Mac app's window, feed, album and artist (spec 039, not installed)
**Was:** A prototype in the browser.
**Is:** The same window in SwiftUI. Three differences. Where the filters of a list do not fit one line, the count, the field and grid or list stand at the end of the last one. The list view has no Length column where the length is not known. A page not built yet has no row in the sidebar and no link, and Home shows the feed until it is built.
**Why:** At 940 points the filters took six lines beside the field; a column of nothing says the app failed to read something; a link to nothing is worse than none.
**Design system impact:** The Mac's measures and plain controls are `ios/Mac/Kit/`; twelve icons of the prototype join the phones' set (history, fans, spark, cart, grid, table, panel, mac, volume, keys, download, folder). The wavy scrubber has a form with its times beside it. No new colour.

### 2026-12-17 · Phones: a strip says the music is on another device
**Surface:** The mini player and the full player on the iPhone, the iPhone app on a Mac and Android, while another device plays (spec 038, not live).
**Was:** Each device showed and played its own music only.
**Is:** A solid accent strip above the player's row, "Playing on **Pixel 9**" with one button, Switch here; "Pixel 9 isn't answering" and "Was playing on Pixel 9" with Carry on here. The player under it, the queue and every press are the other device's. The mini player grows by the strip, and the pages' bottom room with it. With no other device playing nothing differs.
**Why:** The person, 2026-12-16: "mark it in the UI clearly that this is a remote control now", and the solid strip over the quiet one from two pictures.
**Design system impact:** One new piece, the remote strip, made of the existing accent, ink and pill; no new token.

### 2026-12-17 · Bandpass for Mac: the prototype is the design
**Surface:** The native Mac app (spec 039, not built)
**Was:** No Mac app; the iPhone app in a window.
**Is:** A dark Tide window: sidebar, tabs with a queue each, a page of shelves and grids, a side panel (Playing, Queue, Cart, Downloads) and the player. Page titles are 46 to 52 px and shelf titles 36 px. Home opens on two large cards, then shelves. The wishlist is a list beside one record with its tracks, Buy and shelves. Buy lists every format with its price. What is owned has one download button: the press takes FLAC, its arrow the other formats; many are picked by a checkbox on the cover in every whole list, or offered after a purchase.
**Why:** The person, 2026-12-16: lists as shelves and grids "because we have more width", the wishlist "around evaluation and purchase", and after three rounds "otherwise looks good, continue". Words that explain the interface were taken out at their word. Downloads came back the same night: "in items i own allow download, default to flac".
**Design system impact:** Two new icons, `download` and `folder`. The source is `design/mac/prototype/`.

### 2026-12-16 · iPhone app on a Mac: larger text, and grids that follow the window
**Surface:** The iPhone app running in a window on a Mac (Home, Radio, Your radios, Owned, an artist's releases). Nothing changes on an iPhone.
**Was:** The phone's layout stretched: Feed's tile filled the window with no For you beside it, covers stood two across at any width, and macOS draws the app at 77 %, so text was small.
**Is:** On a Mac only, text is two Dynamic Type sizes up. The grids add columns as the window widens, so a tile keeps about its phone size, and Home's tiles share one row when each gets 180 points.
**Why:** The person, 2026-12-16: "font size seems too small, element proportions are weird", and "make sure iOS/iPhone remain the same".
**Design system impact:** none.

### 2026-12-16 · Phones: Radio without a login
**Surface:** Both phone apps (Radio, a radio, the player and mini player, the logged-out page)
**Was:** With no login a first open was Bandcamp's login page, and a lapsed one could only log in again.
**Is:** Radio and the player alone, with no tab bar or Home. The mark and "Bandpass" stand over the title, with Log in, an icon and the words in a pill, where Settings is in the full app. No hearts, listened marks, playlists, ••• menu or filters; a press on an album's row plays it, and the player's names and cover open nothing. "Log in to Bandcamp again" has Listen to radios under its button.
**Why:** The person, 2026-12-16: "without logging in you can still listen to the radios", and "put login as button with icon+text where settings was so it's more clear".
**Design system impact:** One new Tide icon, `person`.

### 2026-12-16 · Phones: neutral greys and quieter radio covers
**Surface:** Both phone apps (all text, sheets and cards; every radio's cover; the moving background)
**Was:** Near-white text with a blue cast on blue-black surfaces; each radio cover in its kind's own strong colour; the background took the playing cover's full colour.
**Is:** Softer, neutral text and surfaces. Radio covers are near graphite with a trace of the kind's hue, and the icon tells the kind. The background keeps the cover's hue at under half the colour. The accent, the listened mark, the logo and the app icon are unchanged. Android's large Play and Pause are dark on the accent, as on the iPhone; the softer text was too faint there.
**Why:** The person, 2026-12-16: "the contrast is a bit too high, specially with the radio icons … not dead but a bit more minimal/cool/mellow". A violet accent was looked at the same day, picked, and put aside: "let me sit with the orange a bit more".
**Design system impact:** Tide's grey tokens changed in `design/android/tide/tokens.json`; the cover tones in `design/android/radio/covers.mjs`. None to the extension's kit.

### 2026-12-16 · iPhone: long-press menus have their icons and their names
**Surface:** iPhone app (every long-press menu, a label's releases, Radio's names, the search field)
**Was:** The menus in Search, an album, the mini player and the player drew no icon, and VoiceOver was given no name for any menu item with one. A label's release had no Share. A radio's name stopped at two lines. Search typed a capital first.
**Is:** Each menu item has its icon and its name. A label's release has Share, as Android. A radio's name has a third line. Search types in lower case.
**Why:** Found beside the Pixel. Share stays on the long press on the iPhone, where Android draws it beside the heart.
**Design system impact:** A menu's icon is `TideIcon.image`, never the view.

### 2026-12-16 · iPhone: a player title stops at two lines
**Surface:** iPhone app (the full player)
**Was:** Three lines, which pushed the playlist buttons against the bottom of the screen.
**Is:** Two lines, then an ellipsis, as Android; larger accessibility text still wraps whole.
**Why:** Seen live on "In The Noise We Found A Signal (feat. AZARI)".
**Design system impact:** none

### 2026-12-16 · iPhone: the start choice in Apple's own controls
**Surface:** iPhone app (the feed, For you, Like this, Owned, Wishlist, an artist's and a fan's list, Settings)
**Was:** Android's entry below, not yet on the iPhone.
**Is:** The same choices and words. The sheets' group uses the Order rows; the list controls use a system menu with a tick, on its own line under the order; Settings uses a grouped list with a tick.
**Why:** The order and the start do not fit one line at an iPhone's width.
**Design system impact:** none

### 2026-12-16 · Phone: each list says which track an album starts on
**Surface:** Android app (the feed, For you, Like this, Owned, Wishlist, an artist's and a fan's list, Settings)
**Was:** Every album started on its featured track and nothing said so.
**Is:** A group, "Albums start on", beside the list's order: First, Featured, Your taste, and Best fit on Like this. The choice is kept a list. For you starts on Your taste and Like this on Best fit; every other list is untouched until a choice is made. Radios have one setting for all of them, in Settings: Default, Popular track, Closest to the radio. Your taste and Best fit are drawn only on a connected device; with no picks from the server the choice stands and a line says albums start on their featured track. The full player's small line names the choice that picked the track ("Popular track · from an album").
**Why:** The person, 2026-12-16: a radio felt random when an album's lead did not sound like why it was there; "add a toggle to other lists", and for radio "have it in the setting to select across all radios".
**Design system impact:** none; the sheet's own group and rows.

### 2026-12-15 · iPhone: the mini player is its own tall card, and the tab bar stays whole
**Surface:** iPhone app (the mini player, the tab bar, notes in the full player, the New playlist field)
**Was:** The mini player sat in the system's slot over the tab bar, 47 pt high whatever it held, with no times; it tucked into the bar on scroll. Notes in the full player covered the playlist buttons.
**Is:** A glass card about 95 pt high with a 46 pt cover, 16 pt at its sides and the seek line between its two times, over a tab bar that never shrinks. It leaves while the keyboard is up. The full player's notes drop in over the cover's top. Create has room before the field's edge. Each page ends above the card. On Home and Radio, which have no bar, what scrolls up fades out under the clock.
**Why:** The person, 2026-12-15: "the player at the bottom looks skinny and without proper padding, it's should taller and with more spacing around text and towards borders".
**Design system impact:** The iPhone's MINI is the drawn card again, no longer Apple's bottom accessory. Android unchanged.

### 2026-12-15 · iPhone: Tide in Apple's own navigation
**Surface:** iPhone app (new, spec 035; drawings from `design/ios/make.mjs`)
**Was:** Nothing on iOS. Android's Home is the hub every page hangs from.
**Is:** A glass tab bar (Home, Feed, Radio, Collection, Search apart) with the mini player over it, which tucks into the bar on scroll. Feed and For you share a tab; Owned, Wishlist, Playlists and Following share Collection. Sheets, menus, swipes and Back are the system's. Tide's colours, type, covers, wavy scrubber and moving map stay, the map at under half Android's strength. The lock screen is Apple's player alone.
**Why:** The person, 2026-12-15: "similar design just native to apple … try to keep the spirit of the design alive"; of the layouts they chose the tabs with "everything accessible same as android just reorganize"; then "the background is a bit too visible, make it darker".
**Design system impact:** Tide gains a glass surface for bars and the mini player, and a `mapStrength` for iOS. Android unchanged.

### 2026-12-15 · Phone: a wave on every level over the radio that plays, and Doesn't belong
**Surface:** Android app (Home's Radio tile, Radio and its pages, the full player's ••• menu)
**Was:** Only the playing radio's own tile or row said so; from Home or a kind it had to be looked for. A track that did not fit its radio could not be reported.
**Is:** Three small bars in the accent beside the name on every level over it (Home's Radio, Your radios, Dance or Listening, the subgroup's chip and section), and on the kind's cover in a dark circle with the kind's name in the accent. The radio itself has them on its cover, wherever that is drawn. They move while there is sound; paused, or with animations off, they stand still. The ••• menu of a track playing from a radio has Doesn't belong, which asks for an optional reason before it is sent.
**Why:** The person, 2026-12-15: "add a playing sign wave or animate the icon of the parents all the way up", and "I'm finding tracks that clearly don't belong". The covers stay still: each is drawn once and kept as a picture.
**Design system impact:** One new mark on the phone, the wave (`Wave`, ui/Common.kt): what plays is in here.

### 2026-12-15 · Phone: Radio is a tree, and every radio has a cover
**Surface:** Android app (Radio and its new pages, the open radio, Home's Radio tile)
**Was:** Radio was a search box over the fan's own scenes in a plain list; an open scene was a heading over albums; nothing had a picture.
**Is:** Radio holds the search, Your radios (one card to a page of its own), Your usual by play count, three to discover, and sixteen kinds in two groups, Dance and Listening; a kind narrows to its subgroups in place and Back widens it. Every radio's cover is a contour map drawn on the phone from its id, its subgroup's icon the hill in the middle, lines only, in its kind's colour. An open radio has its cover, its place in the tree and Play this radio. Dance and Listening show smaller covers that only open; a section's whole heading row presses. Radio's words say radio, not scene.
**Why:** The person, 2026-12-15: "let's make that page nicer … more like a tree"; of three cover styles they chose "look B. lines".
**Design system impact:** Tide gains sixteen cover hues (`Kinds.ALL`), used on radio covers and nowhere else; the accent still marks every control and the playing row. New icon: shuffle.

### 2026-12-14 · Phone: the app's own refresh on open never says the feed is busy
**Surface:** Android app (the notice line on open)
**Was:** Opening the app while the background job read the feed showed "The feed is already being read. Try again in a moment." though nothing was pressed.
**Is:** Only a press (Refresh, Load) that finds the feed busy says so; the open's own refresh stays quiet, and the background job's read lands as usual.
**Why:** The person, 2026-12-14, after installing 0.1.4: the notice came with no press.
**Design system impact:** none.

### 2026-12-14 · Phone: one count line while My collection reads
**Surface:** Android app (My collection, Owned and Wishlist)
**Was:** While a read ran, two counts stood one under the other: "Reading 700 of 1,141 · Stop" and "1,139 of 1,141 items read", the second what the phone held from earlier reads.
**Is:** While a read runs, only "Reading … of … · Stop". The caption returns when it ends ("N items", or "N of M items read" after a Stop); a filter's "N of M items" still shows during a read.
**Why:** Nima and the person, 2026-12-14: the two numbers were confusing.
**Design system impact:** none.

### 2026-12-14 · Phone: every press says it is working and why it failed
**Surface:** Android app (the feed's presses and its Load row, hearts, Share, Add to the queue, Play all, the player's cover back, For you, Like this, Your taste, Fans to follow, Radio, the car's search, shared links, the status lines)
**Was:** On a lost or slow connection many presses ended with no word or the wrong cause: Rebuild feed, a range change and Load did nothing; a second feed run flipped the line to Ready; "Paused by Bandcamp's limit" also meant Bandpass's back-off and its own cap; Like this said "Not enough fans"; For you's Retry was ignored for a minute; Share, Add to the queue and Play all showed nothing for many seconds; a heart could stay "updating" for good; failures read "Couldn't …" with no cause.
**Is:** A press that cannot start says why ("No connection", "The connection is too slow", a pause with its time). A pause names who set it: "Paused by Bandcamp's limit until …", "Paused by Bandpass's own limit until …", "Bandcamp isn't answering. Trying again at …". The Load row reads "Loading older stories…" while the feed is read; a range walk's Retry walks again. Share says "Getting the link…", Add to the queue "Adding to the queue…", Play all keeps its ring until sound or a reason. A press's notice is its own words and then the cause ("Couldn't share this. No connection."). Server lines say "No connection" when the phone has none; Fans to follow has Retry. The player waits on a pause or a lost connection and starts again when it ends; Radio says a failure once. A press before the player is up says "The player is starting. Try again in a moment." From the live pass on the Pixel the same night: a list's current row shows Pause only while the player sounds or is starting, and a press on it pauses or resumes rather than starting it again; offline a press says "No connection. Still trying…" after 5 s and "No connection. Plays again when it's back" by about 18 s, and plays by itself about 5 s after the network returns.
**Why:** The person, 2026-12-14: "do a check in the app in general to see if there are other similar UX issues we should fix", then "all of them".
**Design system impact:** none.

### 2026-12-13 · Phone: Not for me hides nothing; a lost or slow connection says so
**Surface:** Android app (the feed's and every list's Sort and filter sheet, a list row's swipe, every status line, the player's note)
**Was:** "Hidden N · Clear" in the sheets; Not for me took a release out of the feed, For you, Like this, a scene's Play and the car. A lost connection paused every call for 30 s to 15 min and read "Paused by Bandcamp's limit until …" with no Retry; the player retried a track once, then skipped through the queue and stopped after three.
**Is:** No Hidden line, and nothing filtered by Not for me: the swipe stores it (it teaches the night's lists), says "Not for me: <title>" with Undo, and the row stays. A call that cannot go out reads "No connection" (no network) or "The connection is too slow" (a network that did not answer), each with Retry, and pauses nothing. A load past 5 s reads "Still loading. The connection is slow." The player waits on this track with "No connection. Plays again when it's back" and starts again when the network returns; buffering past 5 s shows "Slow connection. Loading…"; while it waits to sound (a first press, a resume, a seek, a skip) both players show the ring and Pause, so a press stops the wait, and the mini player shows the player's line in the artist's place. Play after a failure loads the track again. It reads ten minutes ahead (was fifty seconds), so the next one or two tracks are begun, and the release read for a stream is kept, so their albums open with no signal.
**Why:** The person, 2026-12-13, on the NY subway: "Hidden 3" was unclear, "the user doesn't need to know an item was hidden"; network failures were "attributed to bandcamp rate limiting and requires resets"; "make it clear in the app that it's network connection. also when it's slow"; a press on a slow connection left the button "stuck without anything actually playing".
**Design system impact:** none.

### 2026-12-13 · /ops: an exact crawl speed and an auto-adjust switch
**Surface:** Operator's page (`/ops`, the crawl block)
**Was:** Slower, Faster and Reset only; the ramp and a failure's ceiling (5 s) always decided the pace.
**Is:** A seconds field (1 to 30) with Set, and Turn auto-adjust off/on. Off: no ramp, and trouble still pauses but neither slows the crawl nor sets a ceiling, so the hand can go down to a call a second. The pace table says Auto-adjust on or off.
**Why:** The person, 2026-12-13: 5 s is too slow, 1 s too fast, they want something in between and auto-adjust off.
**Design system impact:** none.

### 2026-12-07 · Room for the mini player only while it is drawn; Reset turns the scenes off
**Surface:** Android app (the feed's Sort and filter sheet, every list page's bottom room, the lists' filter sheets)
**Was:** Rebuild feed and every list's last row kept clear of the mini player even with nothing playing; Reset left Your scenes on.
**Is:** The room under a page is the player's only while the player is on screen (`LocalPlayerShown`, the same condition that draws it); Rebuild feed sits at the bottom otherwise. Reset in the feed's sheet and in a list's sheet also turns every scene off.
**Why:** The person, 2026-12-07: "it should go up and clear the player only when the player is actually on the screen", "reset in the filter page doesn't reset scene selection".
**Design system impact:** none.

### 2026-12-07 · Home's Radio tile: a larger tower on the contour map in the accent
**Surface:** Android app (Home, the Radio tile)
**Was:** A 58 dp tower alone on the tile's surface, bare beside the three tiles with covers.
**Is:** The tower at 87 dp, centred in the covers' box, which holds a still of the background's contour map (`TideMap`) in the accent on the map's ground, index contours stronger. Graphite contours and a muted tower while not connected.
**Why:** The person, 2026-12-07: "make the radio icon on home larger 50%, and add some of the topological style bg … the radio looks bare"; picked option 2 of four (bare, graphite box, accent box, whole card).
**Design system impact:** none to tokens; the background's map now also draws still inside a tile.

### 2026-12-07 · Your scenes: a filter on every list of albums, web and phone
**Surface:** Host page (the feed's rail on the feed, For you and Like this tabs; the row above a fan's collection and wishlist grid; a band's or a label's row) and the Android app (the chip rows of Owned, Wishlist, a band's screen and another fan's page; the feed's and the lists' filter sheets)
**Was:** No list could be narrowed by scene; the scenes atlas (031) was reachable only through Radio (032).
**Is:** A "Your scenes" group under each list's filters: the fan's own scenes that the list holds, largest first, eight drawn and More scenes for the rest, Not in your scenes last, each with its count over the list. On the rail and in the sheets they are switch rows under a head like Who bought, None at its end while any is on; in the web's rows and the phone's chip rows, checkbox toggles and chips after the filters. Several at once keep an album under any of them. The status says where the list is ("18 of 60 in Hypnotic dub techno"). On a band's page the refused cards are hidden in place and shown again exactly; elsewhere Bandpass's own grid or list stands in, as for any filter. A drawn scene keeps its place as the list grows.
**Why:** Spec 033, the parent session's brief, and the person's answers: asked on arrival on every list, a Not in your scenes toggle, several at once, discover not now.
**Design system impact:** `FilterRail` and `CollectionControls` gain `scenes` and `onScene` (`.d.ts`, `.jsx`, `card.html`; the generated `_ds_bundle.js` is not rebuilt here, so the cards show the group once it is); the phone adds `SceneChips` and `SceneSection` from `ListChip`, `SwitchRow` and the sheet head, no new token. Pictures: `docs/specs/033-scene-filter/shots/`.

### 2026-12-06 · Radio's rows breathe, the fan's scenes under a label, a tower icon; grid cells keep their last line
**Surface:** Android app (Radio, Home's Radio tile, a scene's list sheet, the Owned and band grids)
**Was:** Radio's rows were tight under the box, title and sentence nearly the same weight, and every own row on `accentTint`, which read as every row being active. The tile drew a wave. A grid cell's 20 dp clip cut the first letters of its last line ("Track").
**Is:** 28 dp between the box and the first section; rows 14 dp top and bottom; the title `rowTitle` at 500, the sentence `caption` muted 4 dp under it. The fan's own scenes sit under a "Your scenes" label and others under "More scenes" when both show; only the playing row is washed. The tile and Radio use a radio tower icon (`ic_radio`, Tide's 24 dp stroke set). A scene's list sheet has an Order head: Most supporters, Newest, Random, applied on the phone to the scene's 200. The grid cell's bottom room is inside its clip.
**Why:** The person, 2026-12-06: "too tight in spacing … the title and the body are too close in style", "all rows as active?", "a radio tower icon for the radio everywhere", "the rounded corners are going into the text", and the sorts "for the generated list".
**Design system impact:** one icon added to `design/android/tide/icons` (`radio.svg`); no token changed.

### 2026-12-06 · Home's Radio tile opens Radio: a scene search with the fan's own scenes shaded
**Surface:** Android app (Home's Radio tile, a new Radio screen, a scene's list)
**Was:** The Radio tile was a dashed wave reading "warming up", with nothing to press.
**Is:** Connected, the tile's wave is solid in the accent, it reads "Your scenes" and opens Radio; not connected, the dashed wave stays and it reads "Not connected". Radio is the search pill (as Search's), the title, one state line, then scene rows: the name, its sentence in two lines at most, and Play. The fan's own scenes come first on `accentTint` with "N of your albums". A row opens the scene's list, which is the For you list screen under the scene's name, with the sentence as its note.
**Why:** The person, 2026-12-06: "a search box to find the radio, partial match between words without order … with my genre radios up to and marked as my top (shaded bg?)". Spec 032.
**Design system impact:** none: Tide's existing tokens (`surface1`, `accentTint`, `accent`, `textMuted`, `textDisabled`) and the search pill; no new component.

### 2026-12-05 · The contour map's lines take the playing cover's colour
**Surface:** Android app (the background on every screen, the player and the queue)
**Was:** The map's three line channels were always graphite (`map.lines`).
**Is:** While a track is loaded, the three line colours take its cover's most common hue (by pixel count, coloured pixels only; the channels 14° apart), each keeping its graphite lightness, chroma up to 0.20 (OKLCH) and inside sRGB, fading over 1.2 s when the cover changes. A cover with under a tenth of its pixels coloured, or nothing loaded, keeps graphite. Nothing else changes colour: the ground, cards, mini player, text and accent are as they were.
**Why:** The person, 2026-12-05: asked for the app's background to take influence from the playing album without diverging much, today's background kept when nothing plays; after real examples, "just the contour background, nothing else in the app changes color", and the strength at the top of the mock's slider (0.20). The mock with ten real covers is `design/android/tide/contour-tint-examples.html`.
**Design system impact:** `design/android/tide/README.md` Background, channels: the colours follow the cover; `map.lines` stays the graphite default.

### 2026-12-05 · The phone's background moves: a graphite contour map
**Surface:** Android app (every screen's background, the player and the queue)
**Was:** Tide's still background: a 170° gradient, three blue and yellow glows with a colour split, a centre darken, scanlines and noise, seeded per screen.
**Is:** A moving contour map in graphite: three three-body systems push hills over a height field, its contours drawn as hairlines through a fisheye, three tinted channel copies drifting apart, a tilt-shift with a travelling sharp band, an anamorphic streak, grain and a vignette; about 15 frames a second at half resolution, still when animations are off, paused when covered or stopped. Cards keep their surfaces.
**Why:** The person, 2026-12-05: the background was "so boring"; asked for something animated, cheap, dark and cool. In previews: sharp shapes first, then echo and reverb, then three-body motion, then "more natural looking contours, like topological maps", the channel-drift version (T2) three times slower, a lens stack in the order tilt-shift, fisheye, anamorphic, and the graphite palette ("a bit neon/christmas" before). Glass cards with grain were tried and taken back ("I liked the cards the way they were before"). The first phone build cost two thirds of a core on the RenderThread; drawing at half size, the lines once and 15 frames a second brought it to about a quarter, and scrolling to smooth by the person's eye.
**Design system impact:** `design/android/tide/` Background section rewritten; tokens: `color.map` (`base`, `lines`) replaces `color.glow`, and the `background` block is the new recipe.

### 2026-12-05 · A fan's page downloads their purchases whole, private ones included
**Surface:** Android app (a fan's page; Owned and Wishlist keep private items too)
**Was:** A fan's page showed their first hundred purchases with Read all below; private and hidden items were never shown on any list.
**Is:** The first open is a loading page: the fan's photo, name and `@username`, "100/1,248 downloaded" with a bar, and Stop. Then the list, "1,248 bought" below the chips; a stopped download shows what landed ("300 of 1,248 bought, downloaded so far") and Download the rest. Private and hidden items are in every list, the row saying so ("Album · Private · Bought 3 d ago"), and a fan's page has a Private chip, shown when there are any, that keeps only those.
**Why:** The person, 2026-12-05: "get all of them for the people you're recommending ... load it and keep it on device ... (ideally say 100/1248 downloaded). you can have a loading page first. remove them from device 1 week after download." Then: "show private and hidden items and in fact show a pill to filter to it only."
**Design system impact:** none.

### 2026-12-05 · The phone's lists get Random, and keep their order across an album and back
**Surface:** Android app (Owned, Wishlist, a band's or label's page, a fan's page)
**Was:** The order menu had the list's own order, Supporters, Bought by fans you follow and Your taste; opening an album and pressing Back reset the order and the chips.
**Is:** Random is the menu's last order, as on the feed: one shuffle, chosen again a new one. The order and chips are kept with the screen's saved state, so they are as left after an album and back. A fan's page keeps what was read on the device (its download: the entry above).
**Why:** The person, 2026-12-05: "first fan has 100 items in the fan. add an option to load it all. also keep it on device, tapping into an album and back currently loses loaded pages and the sort settings. add random sort to all feed as well."
**Design system impact:** none.

### 2026-12-05 · The phone: Fans to follow beside Radio, and its list
**Surface:** Android app (Home; a new Fans to follow screen)
**Was:** Home's second row was Radio alone, full width with its dashed wave.
**Is:** The second row is a pair drawn as the list tiles above it, same width and height: Fans to follow with three of the remaining fans' profile photos fanned where the covers go (its name, then how many are left, or why none: Not connected, None yet, All gone through), and Radio with a large dashed wave in the preview's place, nothing to press. The tile opens a list in the Recent lists screen's shape: five fans at a time (a removed one lets the next in), per fan their profile photo (48 dp, the feed's fan-chip corner), name, `@username` and "Bought N of yours first · M a year", the row opening their Bandcamp page, a close icon at the end removing them with Undo in the notice (spec 030 AC-6, AC-7). A row opens the fan's page in Bandpass (AC-8): their photo (72 dp), name and `@username`, Play all and Follow on Bandcamp, then their purchases newest first as the feed's rows, under the band page's order menu and chips.
**Why:** The person, 2026-12-05: "the top is now 4 cards, 1. feed/for you 2. fans to follow/radio", then "the radio/ fans to follow row should be the same as the one above it, with card previews", "show the fan photo in the fans page itself too. and only cut to top 5", "basically the fan page is their purchases as a feed, ignore wishlist", "with all feed controls also available", "allows me to remove fans so I can go through the list at my own pace. clicking a fan open their page."
**Design system impact:** none (Tide's surface, row and count styles as they are).

### 2026-12-05 · The phone's Home is direction C: the week, the two lists, Radio to come, the shelf, the log
**Surface:** Android app (Home, frame 01; a new History page)
**Was:** Frame 01: the search row, the Feed card and the For you card one under the other (three covers in a row, a Play pill under them), three count tiles (Owned, Wishlist, Playlists), then Following and Recent lists as rows. No history page.
**Is:** Three groups under the same search row and gear. Listening: a "This week" card with albums heard, hearted (accent) and bought in the mono face, beside a line of albums heard in each of the last fourteen calendar weeks, the latest marked with a dot and each month's name under the week that holds its first day; Feed and For you side by side, each with three covers fanned across the whole card (a cover 64 % of the card's width, each stepping 28 % right and 9 % down) and a 40 dp accent Play (48 dp target) in the front cover's corner, its name and count under them (the feed's age is left to the feed page, so the two cards are the same height); Radio as a row with "warming up" and a dashed wave, nothing to press. Yours: one card with no title, 20 dp below the lists, split in thirds, each centred in its third with a 58 dp accent icon over its name and count and opening its tab: Owned a record sliding out of its sleeve, Wishlist a sleeve with a heart, Playlists a stack of sleeves with a list on the front. Log: History, Following and Recent lists as rows of one card. History lists heard albums newest first, grouped by week ("This week", "Last week", "Week of 16 Nov"), each week with its whole count and the albums this phone can name, each row with its day: the weekday this week ("Monday"), the short weekday last week ("Thu last week"), else the date ("Oct 12", with the year from another year).
**Why:** The person, 2026-12-05: a home that is cute and not generic, with what is theirs and what is recommended clearly apart; feed, For you and the coming radio first, wishlist and collection close, history and following last. Three directions were shown (tuner, rack, readout), then three librarian takes on the readout; the readout was chosen with Play on the covers, three covers centred, Playlists named in full, the log dropped from the top card and History added under the shelf. On the build, the shelf was first drawn as spines cut from covers, packed to the left; the person asked for the three centred and nicer icons, then the icons 40 % larger, the covers across the card, the feed's age off Home and a day on each History row, then the shelf's title gone and its icons 30 % larger again.
**Design system impact:** Frame 01 in `design/android/tide/` is superseded by this layout; three icons join the set (`shelf-owned.svg`, `shelf-wishlist.svg`, `shelf-playlists.svg`, in its 1.8 stroke, details at 1.5); no new tokens (the week's numbers are `count` at 20 sp). History is a new page with no frame.

### 2026-12-05 · The phone: heart, play, More like this on every list row; More like this gets an icon; the player swipes
**Surface:** Android app (the feed, For you and Like this rows; a release's page; an artist's or label's page; the player)
**Was:** A list row drew a grid of four, heart and share over play and queue, the queue only on an album, so the controls changed from row to row. More like this was a long press on a row, a "Like this" pill on a release's and an artist's page, and "Like this" in the player's ••• menu. Skipping in the player was by its buttons only, and the cover's track list turned back only by its switch.
**Is:** One row of three on every list row: heart, play in a filled accent circle of 44 dp (the icons stay 24 dp in 48 dp targets), and More like this with a token. Share and the album queue left the row; Share is on the row's long press, and For you's rows still offer "Add to the queue" by name to a screen reader. More like this has its own icon (`more-like.svg`: the maximize arrows with a small robot whose left and top edges sit on the arrows' lines), which replaces the pill on both pages and leads its menu entries; the player's entry reads "More like this album" ("track" for a track sold on its own). In the player, a swipe across the cover is Next to the left and Previous to the right (80 dp), and a tap on the track list where no track is turns the card back.
**Why:** The person, 2026-12-05: the changing buttons confused; play should be the dominant control (four explorations shown, A chosen, with play larger by less than drawn); a short album's list is mostly empty card.
**Design system impact:** A new icon in `design/android/tide/icons` (drawn in the set's 1.8 stroke, the robot at 1.5); the row's frame 05 grid of four is now a row of three.

### 2026-12-05 · For you's Unheard only hides what the heard chip marks
**Surface:** Host page (feed, the For you tab)
**Was:** Unheard only read the seen record alone, so an album heard on the phone, on its release page or through one of its tracks elsewhere kept its heard chip and stayed in the list (prod, 2026-12-05: 118 of the person's 200 For you albums were in the server's heard record, 47 of the top 50).
**Is:** The filter also hides what the heard record held when the page loaded, as the feed rail does; a mark that arrives later lights its chip and moves nothing until the next load (006 AC-18).
**Why:** The person, 2026-12-05: heard items showing under Unheard only.
**Design system impact:** none.

### 2026-12-04 · The ops page's crawl section gets the speed knobs
**Surface:** Operator's page (`/ops`, the crawl)
**Was:** Pause and Resume only; the pace could be read, not changed.
**Is:** A second row under Pause: Slower, Faster, Reset to 1 a second, and Clear the ceiling while there is one, the Mac page's four as plain buttons; while a ceiling holds, a line says the fastest it allows. The same note line says what a press is doing.
**Why:** The person, 2026-12-04: "add the speed (reset) knobs to the dashboard for me to accelerate it when I want", after a day held at its slowest by slow answers.
**Design system impact:** none: the page's own buttons and caption line.

### 2026-12-03 · The phone: a list read to the end says how many it lists
**Surface:** Android app (My collection, Owned and Wishlist)
**Was:** Under the controls, a list holding fewer items than Bandcamp's summary counts read "1,680 of 1,714 items read" even after its read had reached the end, so a finished read looked partial.
**Is:** Once the last read reached the end, the line is the number listed ("1,680 items"). "1,680 of 1,714 items read" is kept for a read that stopped or failed, "Reading 300 of 1,714" with Stop while one runs, and "12 of 1,680 items" under filters. Home's Owned and Wishlist counts stay Bandcamp's summary. The difference between the summary and its pages is Bandcamp's; the list says what it lists.
**Why:** Live pass, 2026-12-03: Owned read whole said "1,680 of 1,714 items read".
**Design system impact:** none: the same caption line, fewer words.

### 2026-12-03 · A feed story's More like this comes before its tracks
**Surface:** Host page (feed, a story's details column)
**Was:** A story drew nothing of ours until its release details were fetched: More like this and the track list came together, minutes late when the details queue was long (the live pass: 10 of 736).
**Is:** More like this is drawn as soon as the story is drawn, in the place it always had (the right end of the first row under Bandcamp's details), with nothing under it; the track list fills in under it when the release lands. With Like this off nothing is drawn until the tracks are there, as before.
**Why:** The live pass of 2026-12-03: the link needs only the story's own key and band.
**Design system impact:** `kit/WishlistExtras`: no track group (no hairline over nothing) while it has no tracks, no loading line and no note. No token changed.

### 2026-12-03 · Like this: Similar by, Fans also bought or Nearby albums
**Surface:** Host page (feed, the Like this tab's rail, under the field; its cards)
**Was:** Every Like this list was the walk's: albums the seed's buyers also bought.
**Is:** Under the field, a group headed "Similar by" with two chips in the tab's accent: **Fans also bought** (the walk) and **Nearby albums** (the albums nearest the seed in the week's model, the same for whoever asks). The chip marked is the engine the list drawn is from. A press asks again for the same seed: the column reads "Finding similar…", both the switch and the Order group wait (aria-disabled, focus kept), and the new list replaces the old, announced. When Nearby albums cannot answer, the old list comes back, the mark stays on its engine, and one line under the switch says why ("Nearby albums are made with each week's model. None yet." or "This one is not in the model yet. It needs five buyers."). A Nearby card's reason reads "Close to <seed> in Bandpass's model" and its story line "Bought in the same company as <seed>." The choice is remembered on the device. The chips are 44 px tall and the group one tab stop; the arrows move the focus and choose nothing.
**Why:** Spec 027 slice C (AC-16 to AC-18, AC-22): the person's two switches, which engine and which order, to compare the model's list with the walk's by feel.
**Design system impact:** `kit/Recommend`: `LikeControls` gains `engines`, `engine`, `onEngine`, `engineGroup`; `RecCard`'s `story` gains `'near'`. No token changed.

### 2026-12-03 · For you says a newer list is ready
**Surface:** Host page (feed, the For you tab's rail block and footer)
**Was:** A kept list was drawn however old, and nothing said the server had another until Refresh list was pressed.
**Is:** The kept list stays. When the tab is drawn over one, the browser asks once, quietly (no "Reading the list…"); if the server has another list, the block reads "A newer list is ready." in ink under the built line and Refresh list is filled, as Rebuild feed is when an order changes. Refresh list reads it and the line goes. A check that cannot tell says nothing.
**Why:** The person, 2026-12-02 ("Say a newer one is ready"): a five-day-old list showed with nothing saying so. 023 AC-12.
**Design system impact:** `kit/Recommend`: `RecsControls` gains `newer` (one line). No token changed. "Beside Refresh list" is the filled button itself plus the line in the block above it: the footer has no room for a sentence at 216 px.

### 2026-12-03 · Discover: a row for Bandcamp's order and Your taste, the cards drawn in order without being moved
**Surface:** Host page (bandcamp.com/discover, above the results grid)
**Was:** No row; the results were in Bandcamp's order.
**Is:** Where the build has a server and Recommendations is on, the collection's row sits in the results container above the grid, with two orders: Bandcamp's order and Your taste (pressed again, furthest first). The press asks; the mark stays until scores land; then the cards are drawn closest first, unscored after in Bandcamp's order, with "Sorted by your taste, N of M scored". A batch from View more results is asked for and ordered in. A filter change puts the row back on Bandcamp's order. No card is moved in the page: the order is CSS `order` on each card, so keyboard focus still follows Bandcamp's order (the gate of 026 C7).
**Why:** Spec 026 slice C (AC-8). Vue owns the list; a moved node is one it would lose.
**Design system impact:** none. `CollectionControls` as it is, on a dark page for the first time: its ground and ochre edge have not been seen there.

### 2026-12-03 · The wishlist tab: Date added and Your taste, in Bandpass's grid
**Surface:** Host page (a fan's wishlist tab, the person's own and another fan's)
**Was:** No row on the wishlist; Bandcamp's grid in the order added.
**Is:** Where Your taste is offered, the collection's row sits between the tabs and the wishlist's grid with two orders and no filter: Date added (Bandcamp's own, which does not reverse) and Your taste. Your taste reads the whole wishlist first ("Reading 40 of 143", Stop), on its own under 500 items and behind "Read all N to sort" at 500 or more, then asks; sorted, Bandpass's grid stands in Bandcamp's place ("Bandpass's wishlist grid", the heading with the count scored) and Show Bandcamp's grid gives Bandcamp's back exactly. The row and the grid hide on the other tabs and in Bandcamp's wishlist search. Nothing of the wishlist is stored.
**Why:** Spec 026 slice C (AC-8): the wishlist cannot be sorted in place (inline-block cards, twenty loaded of many).
**Design system impact:** `kit/Collection`: `CollectionFrame` gains `label` (the region's name). The row and grid are held to the width of Bandcamp's block and centred by the wiring, since they sit beside the tab's grid, not inside it.

### 2026-12-03 · Like this: an Order group of three in the rail
**Surface:** Host page (feed, the Like this tab's rail)
**Was:** A Like this list was drawn in the engine's order; the rail's Order group was the Feed tab's alone.
**Is:** On the Like this tab the rail has an Order group in the tab's accent: List order, Blended ("Blended, the list and your taste together") and Your taste. A press keeps the list drawn: the mark stays on the order the list is in, the group waits (every row aria-disabled, focus kept) and a line under it reads "Sorting by your taste…"; when the re-cut lands the same cards re-order, the mark moves and the line reads "Sorted by your taste, 412 of 500 scored" or "Blended, 412 of 500 scored". Your taste pressed again runs furthest first; List order and Blended have one direction and draw no arrow. An order that cannot answer leaves the list and says why under the group, once. The choice is remembered on the device. The rows are 44 px and the group is one tab stop; the arrows, Home and End move the focus and choose nothing (a press asks the server, and Your taste pressed again reverses).
**Why:** Specs 026 C1 and 027 slice B (AC-14, AC-15, AC-22): the second of the two switches, default against the model's sort.
**Design system impact:** `kit/FilterRail`: `orders[].reversible` and `orderGroup { blocked, line }` (44 px rows, roving focus, the line). The Feed tab's group is as it was. `card.html` is not updated: its bundle is prebuilt.

### 2026-12-03 · Your taste on the feed: an order in the rail, asked at Rebuild feed
**Surface:** Host page (feed: the rail's Order group, the receipt, the Rebuild curtain)
**Was:** The rail's orders were Newest first, Bought by fans you follow, Supporters, Release date, Fans like you, Random.
**Is:** Your taste sits between Fans like you and Random, where the build has a server and Recommendations is on. Choosing it fills Rebuild feed like any order and asks nothing. Rebuild feed, once the cards are loaded, reads "Sorting by your taste…" in the curtain and in the receipt (Cancel kept) while the scores are asked for, then moves the cards: closest first, a track by its album's score, unscored cards after in Bandcamp's order. The receipt reads "Reordered by your taste · last 7 days · 60 stories · 48 of 60 scored" (pressed again: "furthest from your taste first"); the count follows the live filters; with none scored it reads "Nothing here has a score yet." A failed ask moves nothing: the receipt's note says why ("Your taste: the server did not answer", "Your taste is built overnight. Nothing to sort by yet.", "Your taste needs the Bandpass server.") and Rebuild feed stays filled as the way to try again. Recommendations switched off takes the order out of the rail and a list in it back to Bandcamp's order.
**Why:** Spec 026 slice B (AC-1 to AC-4, AC-7, AC-12). Fans like you stays beside it until the live pass has the share scored at the 7-day range (B3).
**Design system impact:** none. `FilterRail` and `FeedReceipt` are used as they are (the count is the receipt's `note`, the asking line its `message`).

### 2026-12-03 · Your taste takes Your scenes' place on a fan's collection tab and a band's page
**Surface:** Host page (a fan's collection tab: the row above the grid; a band's or a label's music grid: the row above it)
**Was:** Both rows offered Your scenes (016, 017), which sorted by the overlap of an album's scene with the person's. The band page's row was drawn in the development build only.
**Is:** Both rows offer Your taste in its place, where the build has a server and Recommendations is on; pressed again it runs furthest first ("Closest to your taste first" / "Furthest from your taste first"). The press asks; while it asks, the chosen mark stays on the order the grid is in and the row reads "Sorting by your taste…"; the mark moves when the grid is sorted. Sorted, the status reads "Sorted by your taste, 48 of 60 scored" before the shown count; unscored albums follow in the list's own order. With none scored: "Nothing here has a score yet." A failure keeps the grid as it was under one sentence with Try again ("Your taste: the server did not answer"; "Your taste is built overnight. Nothing to sort by yet."; "Your taste needs the Bandpass server."). A stored Your scenes reads as Purchase order with the filters kept. The band page's row is drawn wherever the build has a server: Bandcamp's order, Random, and Your taste while Recommendations is on. With Recommendations off the collection row has no Your taste.
**Why:** Spec 026 slice A (AC-1 to AC-4, AC-6, AC-13, AC-14): one personal order, from the night's model, in the place of the scenes order.
**Design system impact:** none. `kit/Collection`'s controls are used as they are; the words are one table, `TASTE`, in `src/taste/client.ts`.

### 2026-12-03 · The phone: Your taste as an order, and one line that says where its scores stand
**Surface:** Android app (the feed and its sheet, Owned, Wishlist, a band's or a label's list, the Like this list's sheet)
**Was:** The feed's orders ended at Release date and Random, the lists' menu at Bought by fans you follow, and the Like this screen's sheet was Filters alone, titled Filter.
**Is:** Each of those order lists gains Your taste, named "Closest to your taste first" and "Furthest from your taste first" on the order button. A Like this list's sheet is titled Sort and filter and opens with an Order head: List order, which has one way, and Your taste, drawn as the feed sheet's order rows; For you's sheet is as it was. Under the controls that chose it, in the sheet and over the list, one muted line says where the scores stand: "Sorting by your taste…", "Sorted by your taste, 48 of 60 scored", "Your taste: the server did not answer" with Try again, "Your taste is built overnight. Nothing to sort by yet.", "Your taste needs the Bandpass server.", "Nothing here has a score yet."; it is announced politely. The chosen mark moves to Your taste only when scores have landed. On the phone's feed the order applies on the press, as its other orders do, not on Rebuild feed.
**Why:** Spec 026 AC-9, AC-3, AC-4 and its States; the person, 2026-12-02 (one order on every list, turned on and off).
**Design system impact:** none to Tide's tokens: the line is the secondary type with the accent text action. It is not in `Tide.html`.

### 2026-12-03 · The phone: Recent lists on Home, and a Like this list is a screen of its own
**Surface:** Android app (Home, the list screen, a new Recent lists screen)
**Was:** One Like this screen, replaced on each press, its heading in the phone's own words for the seed; nothing of it on Home. A For you list could hold albums only.
**Is:** Home has a row under Following, Recent lists, with its count, drawn as Following's row, and only with a token and at least one link. It opens a screen of the last twenty requests made on the phone, newest first: the title, then the artist and the age on one muted line ("Tirzah · 5 h ago"), 64 dp rows; a press asks the server again. Each list is its own screen on the back stack with its own place; its heading takes focus on arrival and, once the answer lands, reads "Like the album <title> by <artist>" or "Like the track …" when the server says which, and "Like <title> by <artist>" when it does not, in the server's words for what it answered. A For you row that is a track sold on its own is the feed's track row: no queue button.
**Why:** Spec 027 AC-11 and AC-12 (the person, 2026-12-02: a list is made again each time, a history page in Home, as many open as wanted); spec 025 AC-19.
**Design system impact:** none to Tide's tokens. Neither the row nor the screen is in `Tide.html`: both reuse Following's row and Following's list rows.

### 2026-12-03 · Like this is the server's or nothing: no "Use this browser instead", no person cards, no pass lines
**Surface:** Host page (feed: the Like this tab, the For you list, every card's More like this), popup, options page
**Was:** A failed Like this ask offered "Use this browser instead" under its sentence; the list could say "Built here, not on the server." and "· from this browser"; the footer turned to Cancel while the browser walked. The For you list drew a person card after every fourth release. The popup had a Recommendations line under its switch (collecting, the limit reached), and the options page a Recommendations section with three Exploration levels. More like this was on every card whatever the connection.
**Is:** Every failure's one button is Try again. Not connected to the Bandpass server there is no Like this tab and no More like this on any card (feed stories, For you and Like this cards, the wishlist, collection, fan, band and discover grids); Recommendations off takes More like this away too. A browser that disconnects mid-visit keeps the tab and the list it has drawn until the next load, under one line: "Like this needs the Bandpass server." The tab row follows the connection quietly. No Cancel anywhere on the tab. The For you list is release cards only. The popup's line and the options page's section are gone.
**Why:** Spec 027 slice 0, the person's "Remove all three" (2026-12-02): the browser's own walk, its graph and the collection pass leave every build.
**Design system impact:** `kit/Recommend`: `FanCard` and its purchase rows removed (`.jsx`, `.d.ts`, `card.html`); `LikeControls`' button now only ever reads Try again. No token changed.

### 2026-12-03 · Like this: the links to the last requests stand where the empty line stood
**Surface:** Host page (feed, the Like this tab's content column and rail)
**Was:** With no seed chosen the column read "Paste a link to find music like it." A list was kept on the device and drawn again as it was; its address carried the seed's ids and words in the fragment. A failure's button sat under its sentence in the rail.
**Is:** With no seed chosen the column lists the last twenty requests made in this browser: a head, "Recent: 12 · Clear" (after the press "Cleared · Undo", in place, for ten seconds), then a row a request with the seed's title and artist as the server named them and when ("5 h ago"); a row is a link that opens that list in a new tab, 44 px tall. With none, the old line. A list is asked for again on every load and its address is `#bandpass-like=` and sixteen hex characters. Its heading says what was answered ("Like the album Untrue by Burial"). A failure's sentence is in the rail and in the column where the list would be, with Try again there; a new seed on a load reads "This one is new to Bandpass." with "Read who bought it". Reset returns to the links.
**Why:** Spec 027 slice A (AC-6 to AC-10, AC-22): nothing of a result is kept, any number of lists open at once, and a fragment this device did not write asks nothing.
**Design system impact:** `kit/Recommend`: new `LikeRecents` and `RecommendFeed`'s `recents` prop; `RecCard` and `WishlistExtras` gain `onLikePress` (the press is heard on pointerdown and Enter, before the click navigates); `LikeControls` loses `action` and `onActed`, and `FilterRail` its focus hand-off to the footer. No token changed.

### 2026-12-03 · The operator's page names the new ranker as the ranker
**Surface:** Server (`/ops`: the Model in service tile, Recall at 100 by ranking)
**Was:** Anything in service but `model` read "Serving the …, not the ranker" in the attention state; the bars listed whatever keys the report had.
**Is:** A night served by the ranker with the candidate model is the ranker in service (the ok state, its margin over the blend). The bars name it "Ranker with the candidate model" and last week's "Last week's ranker", and the duplicate `model` bar is left out when both are reported.
**Why:** Spec 025 slice 3: the weekly pair reports `serve: "cg"`, which the page would have flagged every night.
**Design system impact:** none.

### 2026-12-03 · The operator's page, hosted: one pipeline page behind a sign-in
**Surface:** The operator's hosted page (`server/ops/`, at `/ops` on the Bandpass server); new
**Was:** The pipeline could be looked at only on the Mac: the crawl page and the nights page of `ml/dashboard/`.
**Is:** One page, signed in to with a password. A row of four tiles at a glance (last night, model in service, archive, crawl), each with its state as a word beside a mark; then Pipeline (the latest run as a strip of its steps, sized by their time, and the last nights as bars), Data and Models side by side (figures, purchases by month, fans and recall night over night, recall by ranking as bars with the one in service in ink), Archive, and Crawl in one block (pace, the last hour, the one Pause or Resume button, events; queue, worker and planner beside them; the configuration read-only beneath). Every chart is one series in ink or grey with ochre only for trouble, has the night's figures on hover and focus, and the same as a table behind it. Paper, ink and ochre; blocks carry the ochre top edge; numerals are Inter's tabular figures, not the mono face (that one is for audio data).
**Why:** The person, 2026-12-02: a page to look at the runs and the crawl from anywhere, reading like a data pipeline's dashboard, with the crawl condensed into one section with its configuration (spec 028).
**Design system impact:** none to the kit. The page names the brand's tokens in its own stylesheet, as the Mac's pages do, because it is served alone; one grey for chart marks (`#6B6A65`) and one darker ochre for text on paper (`#8A560F`) are the page's own and are candidates for tokens if another surface needs them.

### 2026-12-02 · The options page's Research section is the export alone
**Surface:** Options page (development build only)
**Was:** A switch, Research fetcher in this profile, above Export local data, under a line explaining the fetcher.
**Is:** Export local data alone, under a line saying what the file is and that it is sent nowhere.
**Why:** Spec 024: the crawl's calls are made by a worker off this machine, so no profile fetches for it.
**Design system impact:** none

### 2026-12-02 · The crawl page reads the server's queue once the Mac has handed it over
**Surface:** The operator's crawl page (`ml/dashboard/index.html`)
**Was:** The page read the Mac's own queue: a notice when no fetcher (the research Chrome profile) was asking, On disk for the Mac's database, and the upload's progress.
**Is:** Before the handover, unchanged. After it (spec 024) the same page shows the Bandpass server's queue: a notice when no worker has asked, with since when; one line of facts when there are any (the worker's starts today, jobs failed for want of an answer in the last hour, the planner's memory and restarts); Free on the server's volume in place of On disk; and in place of the upload's line, the answer the Mac handed over at and the last one stored. The speed slider ends at a call a second, where the server stops a hand from the network.
**Why:** The queue moves to the server and the fetcher to a rented box; the operator keeps one page. Rendered against a state made by the server's own code on scratch data, worker present and away.
**Design system impact:** none

### 2026-12-01 · The nights page lists the runs on Modal without a comparison
**Surface:** The operator's nights page (`ml/dashboard/nights.html`)
**Was:** A block headed The same night on Modal, each run with Against the server's and What differs columns.
**Is:** The block is headed The runs on Modal, with Run, Took and Outcome; a run that did not end ok reads as failed. The page above it is the jobs' last run, as it has been in serve.
**Why:** Spec 022 slice D, the person's word on 2026-12-01: the server runs no night of its own, so there is nothing to compare against.
**Design system impact:** none

### 2026-11-27 · The recommendations tab is one list, For you
**Surface:** Host page (feed: the rail and the list above Bandcamp's stories), popup
**Was:** A tab labelled Recs (Recommendations without Like this) with a What row (Albums, Labels, Fans, and Local in the development build), Taste and Seed rows, the browser graph's lines (fans and releases held, collecting, bands asked, "Exploration normal · change"), a footer reading Build feed that turned to Cancel, a receipt saying the page was made by a model in the browser, and two model-score lines in the popup.
**Is:** The tab reads For you and is drawn only while the browser is connected to the Bandpass server; without the connection the row is Feed and Like this. Its rail block is the list's own lines: the built line ("Built on the server, 27 Nov"), a line while the list is read or why it could not be (in ink, as Like this draws a failure), Hidden · Clear; with nothing to say the block is not drawn. Under it, Unheard only and the filter rows Purchasable, Albums only and New to me, which now filters the list. The footer reads Refresh list, is disabled while the list is read and never turns to Cancel. The receipt is the server's sentence. The popup's model lines are gone. The moss accent stays: it marks Bandpass's own list as it did. Spec 023.
**Why:** The person, 2026-11-27: one list, the server's, under one name on the web and the phone. A source or knob that does not shape that list has no place beside it, and a tab that cannot have a list is not offered.
**Design system impact:** `kit/Recommend`: `RecsControls` loses `settings`, `explore`, `graph`, `collecting`, `bandsLine`, `step`, `onChange`, `onOpenOptions` and `whatOptions`, and its segmented rows; `BuiltInfo` is the line alone; `GenerateSettings` and `ExploreLevel` leave the `.d.ts`. `kit/FilterRail`: `tabs` takes `recs` beside `like`, the middle tab reads For you, an active tab that is not drawn reads as Feed; `applyLabel` is Rebuild feed, Refresh list or Find similar. `FanCard` is still in the kit with no list to draw it (023 tasks, C1). None to the brand.

### 2026-11-20 · A track of an album you have heard reads heard
**Surface:** Host page (feed, recommendations, collection, wishlist and fan pages), Android (feed, For you)
**Was:** Hearing one track marked it and its album heard, but a story for another track of that album still showed unheard: no headphones chip, kept by Unheard only, counted in the unheard count.
**Is:** A track card whose album is heard shows the heard chip, leaves under Unheard only and drops out of the count, on both devices. Discover and the band page still read the card's own mark.
**Why:** The person, 2026-11-20: hearing part of an album should keep its other tracks from coming back as new.
**Design system impact:** none

### 2026-11-20 · The phone player jumps by album
**Surface:** Android (the open player)
**Was:** Previous, play, Next spread evenly across the row, the skips drawn at 28 dp.
**Is:** |<< and >>| at the row's ends (48 dp touch, 28 dp glyph, muted), Previous and Next drawn at 36 dp, spread evenly with play in the room between the album buttons (about 14 dp of air either side of play on the Pixel 9; a first cut set them flush against it, too close for the person). >>| goes to the first track of the next release in the queue; |<< to the start of the release before this one, as ↑ and ↓ step the run on the web. A track from an album counts as that album. The whole row is 308 dp, so it fits a 360 dp phone.
**Why:** The person, 2026-11-19.
**Design system impact:** Two icons added to the Tide set, `next-album.svg` and `previous-album.svg`, drawn as the skip glyphs with a second triangle.

### 2026-11-20 · The phone player's cover turns over to its album's tracks
**Surface:** Android (the open player)
**Was:** The large cover was a picture only; the album's tracks were a page away (the title or album name opens it, and closes the player).
**Is:** A tap on the cover turns it over (a 450 ms turn about its vertical axis; a cut with animations off) to the album's tracks on the card's own surface: the album's name over its year and buyer count ("2021 · 312 buyers", "1,000+ buyers" past the two pages read; "Couldn't open this album" when it cannot be read) with a switch at the top right (a new `cover` icon, a vinyl record: rim, one groove, label, hole; a first frame-with-a-disc read as Instagram's logo to the person), then number, title, time, the playing track marked and scrolled to, unplayable ones dimmed. A tap on a track plays it and rebuilds the queue as the album page's row does. The switch, or Back, turns it back; the controls outside the card work as ever and leave the tracks showing. While the playing track is on the list the tracks stay; once play leaves the album (Next into the rest of the feed, say) the card turns back to the new track's cover. The album is read on each turn only, through the same 30-day cache as the album page, so skipping with the cover up reads nothing.
**Why:** The person, 2026-11-19. A first cut turned back on any tap outside the card, which ate a press on Next; the person asked for the switch instead.
**Design system impact:** One icon added to the Tide set, `design/android/tide/icons/cover.svg`, in the set's 1.8 stroke.

### 2026-11-20 · Four small fixes: seen is heard, counts match what shows, the tab you chose stays chosen, separators on the phone
**Surface:** Host page (the feed rail, the Like tab's address); Android (counts)
**Was:** Mark all as seen hid stories on this browser only; "Unheard only 9" sat beside "10 stories" because a fan's activity row stays visible under the filter but was not in the switch's count (the same for every switch); leaving Like this for Feed kept `#bandpass-like=…` in the address, so a reload or Back opened Like this again; the phone wrote "117 of 1696", "1466 unheard", "1234 of 1466 stories", "1234 of 5,000".
**Is:** Mark all as seen also marks the stories heard (the headphones chip, and the phone's Unheard only) once its Undo has passed; Undo in time leaves no heard mark. A switch's count is what the page shows with it on, the rows it cannot judge included. Leaving Like this drops the fragment and coming back restores it. The phone writes 1,696 and 1,466 as the web does.
**Why:** The person, 2026-11-20: "seen and heard are all the same concept" and "fix" for the three findings of the evening pass. The press that "landed on Like this" is my reading of it: the tabs never move under a press, but the kept fragment reopens Like this on the next load.
**Design system impact:** none.

### 2026-11-20 · The nights page shows a night while it runs
**Surface:** The operator's nights page (ml/dashboard/nights.html, not shipped)
**Was:** A night in progress did not show: the page read the last finished report, and the scheduler's record leaves out a night started by hand.
**Is:** While a night runs the "Next night" tile reads "Now · Running · on predict for 4 min" and a "Running now" block lists the steps done (time, peak memory) and the one it is on. A night that started over six hours ago and left no report reads "Did not finish" with the last step it finished.
**Why:** The person, 2026-11-20: a manual night was running and the page showed no running job.
**Design system impact:** none.

### 2026-11-19 (late night) · A link shared too soon says so
**Surface:** Android (a link shared to Bandpass from another app)
**Was:** A second link shared within half a minute of the first was dropped without a word: the screen stayed on the last list.
**Is:** It says "One shared link every half minute. Share it again in a moment." in the snackbar the other share answers use.
**Why:** S6 live pass, 2026-11-19: a share that does nothing reads as broken. The half minute itself stays (the security review: another app sharing again and again would spend the person's Bandcamp calls).
**Design system impact:** none.

### 2026-11-19 (late night) · The server's list says where it was made; a paused Next settles
**Surface:** Host page (the Recs tab's receipt line; the player bar)
**Was:** Over a list built on the server (What: Local) the receipt read "Everything on this page was generated by a model trained only on your activity and in your browser. No data ever leaves your device…", which is not true of that list. After the fix above, Next on a paused bar moved to the track and stayed paused, but the bar read "Loading…" until something played. The job row's hold listened for pointer events, which the live check's pointer did not deliver; it now listens for the mouse events the kit's other hover states use.
**Is:** Over the server's list the receipt reads "Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser." A browser-built list keeps the old sentence. A track loaded paused clears "Loading…" at once.
**Why:** Live check, 2026-11-19, after the person reloaded the extension. The receipt is a claim about the person's data; it must be true of the list under it.
**Design system impact:** none (copy and behaviour; `FilterRail`'s hold now uses mouse enter and leave).

### 2026-11-19 (night) · Six small findings of the evening pass
**Surface:** Host page (the rail, the Recs tab, the player bar and its album drawer)
**Was:** A page that opened on the Recs tab started a build by itself when its list was over half an hour old; the job row under the tabs came and went above the filters and moved them a row under a press; a Fans list showed Unheard only and the three chips, all at 0 and doing nothing; a build said "Building the feed…" for a minute or two with no count; the album drawer read "1 tracks" and numbered a track release's only track 0; Next and Previous on a paused bar started playing.
**Is:** A page that opens on Recs draws the stored list, however old, under its "Last built" line, and builds only on a press (the tab or Build feed). While the pointer is in the rail the job row neither comes nor goes: a row already up stays on its last count, one that starts waits, and both catch up when the pointer leaves. A Fans list has no Filters block. A build reads "Building the feed · Reading what Bandpass holds · 1 of 3", then "Ranking · 2 of 3", then "Saving the list · 3 of 3", the screen reader's line the same words. The drawer reads "1 track" and numbers a lone track 1. Next and Previous on a paused bar move to the track and stay paused; playing, they play it.
**Why:** The person, 2026-11-19: "fix them", the evening pass's open findings (`docs/usability/log.md`).
**Design system impact:** `FilterRail` holds the job row under the pointer (`kit/FilterRail/FilterRail.jsx`); `RecsControls` gains `step` (`kit/Recommend/Recommend.d.ts`, `.jsx`); `AlbumDrawer` agrees "track" in number. No token, no colour.

### 2026-11-19 (night) · A Like this card's story line names the seed
**Surface:** Host page (the Like tab's cards)
**Was:** Every card in the story frame read "**Fans like you** bought this.", the Recs list's line, on a list that is about a pasted release and not about the person (live pass, 020 S1).
**Is:** On a Like this list the line reads "**Fans of Untrue** also bought this." (the seed's title, or the artist's or label's name), the bold part as before; the Recs list keeps "Fans like you bought this." and "Close to what you buy.". The stamp stays "recommended". A pasted link's look-up, and the one buyer list read for a release the server barely knows, now go ahead of the queue as a play press does, so "Looking it up…" no longer sits for two to eight seconds behind the cards' details; the browser's own read of fan pages keeps the queue's pace.
**Why:** The person, 2026-11-19: both were findings of the live pass. The reason beside the art says "117 of 1,696 fans who bought it also bought this"; the line above now says what "it" is.
**Design system impact:** `RecCard` gains `seedTitle` (`kit/Recommend/Recommend.d.ts`, `.jsx`); no token, no colour, no new type.

### 2026-11-19 (night) · The nights dashboard: the next night, a run by hand named as one, and what a score is
**Surface:** The operator's nights page (ml/dashboard/nights.html, served by the crawl service, not shipped)
**Was:** The first tile read "Last night · Finished" and "Took 4 min" over a report of one step run by hand; nothing said when the next night starts; the scores chart showed negative numbers with no word on why.
**Is:** A report that lacks one of a night's steps (build, predict, scenes, like) reads "Last report · Partial run · only like, not a whole night", its time tile "Took, for like alone", and it is left out of the "How long a night took" bars (the table lists its steps). A "Next night" tile reads "in 9 h 38 min" over the start in local time and UTC ("· trains the ranker" on Sundays), "Running" or "Due now" in their cases. The scores chart's note says the ranker's output has no zero and only its order means anything.
**Why:** The person, 2026-11-19: the page said four minutes for a night that took far longer, and they asked whether negative scores were expected and for the hours until the next run.
**Design system impact:** none.

### 2026-11-19 (evening) · Android: Like this, a long-press menu, a ••• in the player and a list under its own heading
**Surface:** The Android app (Tide): every row that shows a release, the player, an artist's or label's page, the search field, a new Like this list screen
**Was:** Like this lived only in the extension's rail. No row on the phone had a long press but a playlist's, the player had no overflow, and Tide has no frame for either or for this list.
**Is:** While the phone holds a sync token (spec 020 slice B), a long press on a release's row opens the app's own menu at the row, the one a playlist's long press opens, with one entry, **Like this**, 48 dp tall and spoken "Like this, <title>": on the feed's, For you's and the Like list's rows, the collection's cells and wishlist rows, an album's or a track's search result, a playlist's track, and a release on an artist's or label's page. The player gains a ••• (the existing more icon) after Queue in its top row, opening the same menu for what is playing. An artist's page gains an outlined **Like this** pill beside the filled Play all, drawn as the player's More playlists pill is; a label's page, which has no Play all, has the pill alone. With no token none of these is drawn and no row has a long press. A link pasted into the search field draws one accent line under the chips, **Find music like this link**, in place of "No results". The list is For you's screen: the heading "Like <title> by <artist>" ("Like <name>" for an artist or a label, "Like this" until a shared link is found) in the screen title style, which takes focus on arrival; under it, in muted secondary and announced politely, the press's line ("Looking it up…", "Finding similar…", "This one is new to Bandpass. Reading who bought it…"), then nothing while the list is fresh, or "Last built 12 Nov" once its night is over three days old. When a press gives no list, the extension's sentences stand there with **Retry** in the accent at the row's right edge, over that seed's last list when there is one and alone under the heading when there is not; a refused token reads the Sync section's own line with no Retry. A row's reason reads "6 of 37 fans who bought it also bought this" or "Fans who bought it also bought this". Text shared to the app that holds no link, or a share to a phone with no token, is answered in the app's notice ("Paste a link to an album, a track, an artist or a label.", "Like this needs the Bandpass server. Connect it under Sync.").
After the reviews, the same evening: an album's page carries the same outlined pill after its heart and playlist controls; "A Find similar is already running." reads "A Like this is already running." on the phone; a link that does not resolve says the extension's lines ("Bandcamp's search did not find that artist. Paste one of their release links.", "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated."), and a thin seed whose buyer list Bandcamp would not give says the pause's line or "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated."; a share while logged out says "Log in to Bandcamp, then share the link again."; the Filters control stands over a list screen with no list whenever entries are hidden, so Hidden · Clear is reached from "Everything similar is already yours or hidden." (For you too); the long press is spoken "see more for <title>".
**Why:** Spec 020 AC-22 to AC-26. The spec says "sheet"; the app's long-press surface is already a menu (playlists), and a full sheet for one entry would be a second pattern. "A Find similar is already running." has Retry here, unlike the extension's: on the phone there is no other tab whose list will land. A pasted link is pressed, not taken on paste, because a half-typed address already parses as one.
**Design system impact:** none to tokens or icons: `ic_more`, the `body`, `secondary` and `screenTitle` roles, `accent`, `outline`, `textMuted`, the `pill` radius. The menu wears Material's own surface, as the playlist menus do. Owed to Tide: a frame for the long-press menu, for the player's top row with three controls, and for this list's heading with its line and Retry. Not yet looked at on the phone.

### 2026-11-19 (late) · Like this from the server: four sentences, one button, and where the list was built
**Surface:** Host page (the rail's Like this controls and the Like tab's cards and seed line)
**Was:** 019's Like this had one status line and nothing after it; a card's reason read "Bought by 3 fans who bought Untrue"; nothing said where or when a list was built; with no list yet the column kept "Paste a link to find music like it." (or "Looking it up…" for a seed it already knew) through a press.
**Is:** On a device connected to the server (spec 020): the status line says which of four things happened ("The server did not answer.", "This device is no longer connected. Check Sync on the options page.", "Too many requests just now. Try again in a minute.", "No data yet. The server builds it overnight."), in ink, and under it sits one text button in the rail's link style, 44 px tall, **Use this browser instead**; "A Find similar is already running." has no button. Pressing it replaces the sentence with "Using this browser's own data." and moves focus to Find similar, which stays Find similar: that walk has no Cancel, and neither has an ask of the server, which cannot be recalled (the footer is Find similar, greyed, for the seconds it takes; Cancel is only for the walk this browser can stop). A press that is not taken (a Recs build is running) keeps the button and the focus on it. A thin seed reads "This one is new to Bandpass. Reading who bought it…". A muted line under the field says where and when the list on screen was built: "Built here, not on the server." for the button's list, "Built on the server, 19 Nov" for the server's (the Recs tab's words), "Last built 12 Nov" once its night is over three days old, "Last built 12 Nov, the server did not answer" over a kept list once the status line no longer says so itself (006's words, no full stop, as the Recs tab writes them; never the same sentence twice, one over the other). The seed line of the button's list ends " · from this browser". A card's reason reads "6 of 37 fans who bought it also bought this" for a single release, or "Fans who bought it also bought this" for an artist's or label's list and for one walked from the buyers the browser read. The column shows the status line's words during a first press, "Finding similar…" for a seed opened from More like this.
**Why:** Spec 020 AC-14, AC-17, AC-18: the person chooses the source, nothing switches by itself, and a sentence must be true for its case. The note sits above the status because it is about the list, the status about the press.
**Design system impact:** `LikeControls` gains `action`, `note` and `onActed` (`kit/Recommend/Recommend.d.ts`, `.jsx`, a second state in `card.html` at the rail's 216 px); `FilterRail` passes `onActed` to move focus to its footer action. No token, no colour: the note is `BP.muted`, the button is the kit's own `Action`. The kit in this repository is the design system's home from 2026-11-19 (the person: the Claude Design project is being retired), so nothing is owed elsewhere.

### 2026-11-19 · Android: For you, a card on Home and a list screen, and Not for me by a swipe
**Surface:** The Android app (Tide): Home, a new For you screen with its filter sheet, the feed's filter sheet
**Was:** Home held the Feed card, three tiles and Following. Tide has no frame for recommendations, for a swipe on a row, or for a list the person can take things out of.
**Is:** A For you card under the Feed card, the same card (name, a line or two in the muted secondary style, three covers, the accent pill "Play For you"); with no list it is the one line that says why and nothing else. The screen is the feed's screen less its order, range and Who bought: the title, the list's note in muted secondary, the filter button, three chips with what each alone keeps, "47 of 200 albums", then the feed's row with the server's reason where the story line is. A row swiped to the left past half its width leaves at once; while it slides, the space under it is `surface2` with "Not for me" in muted secondary at the right edge, drawn only while the row moves because a row at rest is see-through. The app's notice then reads "Hidden <title>" with Undo. The sheet is the feed's sheet with one section, Filters, whose last row is "Hidden 12" in the body style with a Clear action in the accent, and Clear asks in a dialog before it empties the set on every device. The feed's sheet gains the same last row.
**Why:** Spec 021, the person's answers of 2026-11-19: a card on Home, the feed's row, a swipe with Undo, one Hidden line. Built from frames 01, 05 and 06 so nothing new had to be drawn.
**Design system impact:** none to tokens or icons: `surface1`, `surface2`, `sheetFlat`, `accent`, `textMuted`, the `sheetTitle`, `secondary`, `caption` and `body` roles, the existing filters, back and close icons. Owed to Tide: a frame for the For you card and screen, and for the swipe, which is the app's first; and the confirm dialog, which wears Material's own surface and type as the playlist dialogs do. The Hidden row has no "·" before Clear: the action sits at the row's right edge. After the UX review the words under a sliding row are in the text colour and the sliding row is opaque on `baseMid`. Not yet looked at on the phone.

### 2026-11-19 (night) · Android: Rebuild feed clears the mini player
**Surface:** The Android app's Sort and filter sheet (Tide, frame 06)
**Was:** The sheet left 76 dp under Rebuild feed, the mini player's height before it gained its scrubber (2026-11-03); with a track playing the button sat under the player and could not be pressed.
**Is:** The sheet leaves the player's whole height, from the one number every list's bottom room already uses (`playerRoom()`: the bar, the scrubber, 24 dp).
**Why:** The person, 2026-11-19: "the apply button is under the player and can't be accessed."
**Design system impact:** none: the sheet's own padding; Tide's tokens are unchanged.

### 2026-11-19 (night) · An order is drawn as chosen once the grid is in it
**Surface:** Host page (the row above a fan's collection grid)
**Was:** Pressing Supporters, Bought by fans you follow or Your scenes on a collection not yet read lit that chip with its arrow at once, over a grid still in Bandcamp's order, beside "Your scenes needs the whole collection · Read all 4,863 to sort".
**Is:** Until the collection is read (and when it is private, empty, unreadable or fetching is off) the chip drawn as chosen is Purchase order, the order the grid is in. The line and its Read action are as before; the pressed order is drawn from the moment rows are sorted by it.
**Why:** The live pass, 2026-11-19: a lit chip over an unsorted grid read as applied.
**Design system impact:** none: `CollectionControls` is given the applied order; its props and drawing are unchanged.

### 2026-11-19 (night) · A press that lands as Build feed turns into Cancel is not taken
**Surface:** Host page (the rail's footer on the Recs and Like this tabs)
**Was:** One button, Build feed or Find similar while idle and Cancel while a build runs; the label could change under the pointer, so a press meant for one landed on the other (the rail also starts a build by itself when Recs is the restored tab).
**Is:** For 600 ms after the footer turns either way, a press on it does nothing.
**Why:** The live pass, 2026-11-19: the first press of a session was a coin toss between starting and cancelling a build.
**Design system impact:** none: the kit's footer is unchanged; the wiring declines the press. If the one-slot swap keeps costing presses, the kit change is Cancel on the job row.

### 2026-11-19 (night) · A recommendation card's numbers and its first seconds
**Surface:** Host page (recommendation and Like this cards)
**Was:** "0 supporters" over six supporter photos when Bandcamp's count had not been read; "68 supporters · 86 fans like you"; the top card of a list reading "Loading the details" with no art for as long as the queue ahead of it took (forty seconds behind a running build), though the server's list knew its title.
**Is:** A count of 0 is left out of the note, which then leads with the reason. The count is never below the fans the reason says bought that release. The first three cards of a list ask for their details ahead of everything queued. A card of the server's list draws the title, artist and art the list carries when the browser's own graph has never seen the album.
**Why:** The live pass, 2026-11-19: numbers the page itself contradicted, and the card the person looks at first was the last to fill in.
**Design system impact:** none: `RecCard` already draws a note with no count.

### 2026-11-19 · The server's list says where and when it was built
**Surface:** Host page (the recommendations rail's build line, What: Local)
**Was:** "Built just now" (the moment the browser fetched the list) over "Early: 0 fans of the 100 it needs", the browser model's own note, under a list the server had built hours earlier from the whole crawl.
**Is:** "Built on the server, 19 Nov" for the server's list while it is fresh; "Last built 12 Nov" past three days and "Last built 12 Nov, the server did not answer" for a kept copy, as before. The "Early" note is not drawn for Local.
**Why:** The live pass of 2026-11-19, first night of server lists: nothing on the rail said the list came from the server, and the one note under it described a different model and read as a fault.
**Design system impact:** none: the build line's own slot.

### 2026-11-19 · The scenes line speaks when Your scenes is chosen, and says "none yet" in its own words
**Surface:** Host page (the row above a band's or label's grid; the heading over a fan's collection grid)
**Was:** A band page drew "Your scenes did not load: the service did not answer" on every load once the scores failed to come, whatever order was chosen, and the same words when the server had answered that it has built none for this fan yet.
**Is:** The row says nothing about the scenes until Your scenes is the chosen order. Then: "Loading your scenes", or "No scenes yet. The server builds them overnight." when the server has none for this fan, or the old sentence when nothing answered. The collection heading adds "; no scenes yet, the server builds them overnight" in the same case.
**Why:** The live pass of 006, 2026-11-19: with the sync connected and no night finished, every band page opened with a failure nobody had asked about, in words that were not true. The person's ask the same day.
**Design system impact:** none: the row's existing status slot and the heading's own line.

### 2026-11-19 · The feed's Unheard only hides what was heard on another device
**Surface:** Host page (the feed's rail and story list)
**Was:** "Unheard only" on the feed hid what the feed's own seen record held; a release played on the phone lit its chip on the laptop and stayed in the list for good.
**Is:** It also hides whatever the heard record held when the page loaded, marks from another device among them, and the count beside it follows. A mark that arrives while the page is open lights its chip and moves nothing until the next page load.
**Why:** The live pass of 006, 2026-11-19: the person's own scenario ("I listen on the phone, it is hidden from Unheard only on the web") did not hold on the feed. Spec 006 AC-18, BP-1.
**Design system impact:** none.

### 2026-11-18 · Android: a Sync section on the admin screen
**Surface:** The Android app's Settings screen (Tide), above Data
**Was:** Pacing, Background, Data, Account.
**Is:** A Sync section with the extension's words: "Paste your token" above a masked single-line field (a 1 dp accent border, the minimum touch height, the body style), a Connect action, one status line in the muted body style as a polite live region, and "Disconnect this device" as an action row. The field shows while nothing is connected and again when the token was replaced or is for another account. A build with no server says "None in this build". The screen is closed to autofill services.
**Why:** Spec 006 AC-9 and AC-19, the same section as the options page.
**Design system impact:** none: Tide's existing `Section`, `Line` and `Action` rows and its tokens; the field is the search screen's `BasicTextField` with a border. Not yet looked at on the phone.

### 2026-11-18 · A Sync section on the options page, with the first text field on a surface of ours
**Surface:** The options page, development build only: a third block, Sync, after Recommendations and before Metrics and Research
**Was:** No sync, and no text field on any Bandpass-owned page (019's field is in the rail, on the host page).
**Is:** The page's own card (ground, hairline, the 3 px ochre top edge). A password field labelled "Paste your token" with a Connect button; one status line; "Disconnect this device". The field is 019's treatment at the options page's sizes: a 1 px ochre border on ground, no radius, 13 px, 44 px min-height. Buttons are drawn at the page's 32 px inside a 44 px hit area. The status line's standing is a live region; the elapsed time beside it ("2 min ago") is outside it, so it is not read out every minute. The field is there while nothing is connected, and comes back beside Disconnect when the token was replaced or belongs to another account. Focus follows the control that took the pressed one's place.
**Why:** Spec 006 AC-9 and AC-19: a device connects by one paste, and a failure is a line here, never a toast or a badge on a Bandcamp page. The UX review (2026-11-18) asked for the field's return on a replaced token, the focus moves, the narrow-width fix and the quieter live region.
**Design system impact:** none for now: no new token, and the field is inline on one page. If a second owned surface needs a text field, 019's `LikeControls` field and this one become one kit component, to sync to the Claude Design project then.

### 2026-11-17 · The heard chip has an off state you can press
**Surface:** The art of the feed's stories and of the Recs and Like cards; on Android, the feed rows' art (the bare headphones in muted on a dark chip; heard, the check on the brand's ochre, `ic_headphones` and `ic_headphones_heard` added to the Tide icons)
**Was:** The heard chip (headphones with a check, ink on light ochre) drew only on a heard release.
**Is:** An unheard release shows the bare headphones in muted on paper, the chip's shape and place, as a button named "Mark as heard" with a 44 px hit area (transparent below and right of the 34 px chip). Pressed, the release is marked heard and seen, so the chip lights and "Unheard only" hides it, as a play would. One way: the lit chip stays a mark, not a button. The grids keep the chip for heard releases only.
**Why:** The person, 2026-11-17: to correct the record when a play was missed and clear those items quickly.
**Design system impact:** `HeardChip` gains `heard` and `onMark`, `IconHeadphones` gains `check`, `RecCard` gains `onMarkHeard`; to sync to the Claude Design project.

### 2026-11-17 · More like this on every card
**Surface:** Every card Bandpass draws for: the feed's stories (their track list), the wishlist, collection and fan pages, discover, a band's grid (the extras' top row, before the track count), and the Recs and Like cards (their actions row, after Not for me)
**Was:** Like this started only from a pasted link in its tab.
**Is:** A text link "More like this", ink with the ochre underline as our other links in host rows, named "More like <title>", opening the person's feed in a new tab with Like this seeded by the card. In the extras row its 44 px hit area comes from padding a negative margin takes back, so the row keeps its height.
**Why:** The person, 2026-11-17.
**Design system impact:** `WishlistExtras` and `RecCard` gain `likeHref`; to sync to the Claude Design project.

### 2026-11-17 · An album page marks the tracks the person owns
**Surface:** Host page (an album on a band's subdomain): Bandcamp's track list, after each owned track's title
**Was:** Nothing; Bandcamp says "You own this" on a track's own page only, so an album with one bought track looked unbought.
**Is:** The kit's owned glyph (`IconOwned`, 12 px, ink) after the title link of each owned track's row, named "You own this", in a closed shadow root; nothing with Bandpass off.
**Why:** The person, 2026-11-17. They asked for Bandcamp's red heart and chose the kit's check over it when asked: Bandcamp's marks stay out of our UI.
**Design system impact:** none (an existing glyph on a new surface).

### 2026-11-11 · ` plays the album from the start; the digits seek again
**Surface:** Options page, the keyboard shortcuts block
**Was:** "1 to 9 play that track of the playing album".
**Is:** "0 to 9 seek to 0 % to 90 % of the track" again, and a fixed row "Play the album from its first track" with the ` key.
**Why:** The person, 2026-11-11: one key to queue the whole album beats picking a track by number.
**Design system impact:** none.


### 2026-11-10 · Story cards show their whole track list
**Surface:** Host page (feed): the Recs and Like this cards, and the feed's own stories
**Was:** `WishlistExtras`'s list capped at 130 px and scrolling inside the card (the entry "Feed stories list their album's tracks" below, the same day).
**Is:** The whole list, as tall as its tracks, with no inner scroll; the playing row is lit but never scrolled into view, since that would move the page. The grids (wishlist, collection, discover, band pages) keep their cap.
**Why:** The 019 live pass (HIGH): on cards stacked one under another the pointer is nearly always over some card's list, so the wheel scrolled tracks instead of the page and a long list felt stuck.
**Design system impact:** `WishlistExtras` takes `listHeight: 'none'` (`.d.ts` and `.jsx`); `RecCard` passes it. Push with `/sync-design`. `kit/overview.html`'s feed stories should drop the cap the next time it is touched.

### 2026-11-10 · Like this: a third rail tab in deep blue, with one field
**Surface:** Host page (feed): the rail's tab bar, the Like this tab's controls, the list that stands in for the story list while the tab is active (spec 019)
**Was:** Two tabs, Feed and Recommendations; two accents, ochre and moss.
**Is:** Three tabs, **Feed · Recs · Like this**, each label on one line in the 216 px rail. Like this has its own accent, a deep blue (`#2B3566`, light `#C5CDE8`, ground `#F7F8FC`), on the rail and on its cards; the playing cover, the playing and heard chips and the bar stay ochre. The tab's controls are one labelled field, "Paste a Bandcamp link" (44 px tall, ink on the blue ground, the blue hairline, 400 characters), a status line, Hidden · Clear; the footer reads Find similar. The seed line sits in the receipt row above the list.
**Why:** The person, 2026-11-10: a tab of its own, in a dark deep blue. The hue (230, L 28) is far from Bandcamp's link blue (208, L 49) and its cyans; it reads 10.97:1 on its ground (UX review).
**Design system impact:** `theme.js` gains `LIKE` (RECS's keys) and `styles.css` `--bp-like-*`; `FilterRail` takes `tabs.like` and a `like` prop, its `applyLabel` gains "Find similar"; `Recommend` gains `LikeControls` with its `.d.ts`, and its card shows it. The brand's two-accent story (`BRAND.md`) now has a third accent; push with `/sync-design`. Open for the live pass: whether a blue edge on a card beside Bandcamp's blue links still reads as Bandpass's. Amended in the UX review the same day: the field's border is the accent itself (the 38 % hairline read 2.1:1), its label muted like the other rail labels, a failure line in ink; the rail's footer now hears an aria-disabled press so the caller can say why nothing happens (Recs and Like this both do).

### 2026-11-10 · < and > seek 20 s
**Surface:** Options page, the keyboard shortcuts block
**Was:** "Seek back or forward 10 s".
**Is:** "Seek back or forward 20 s"; the keys scrub 20 s, and the comma and period keys work without Shift.
**Why:** The person, 2026-11-10.
**Design system impact:** none.

### 2026-11-10 · Feed stories list their album's tracks
**Surface:** Host page (feed): every album or track story, at the end of Bandcamp's details column under the art (after the title link and Preview)
**Was:** A story showed only Bandcamp's title and its featured track; the tracks were in the album drawer once it played.
**Is:** `WishlistExtras`'s count and track list as the recommendation card draws it (no artist line, no cart row: Bandcamp's buy link sits above), 300 px wide in the art's column, 130 px cap. An album story lists its own tracks, a track story its album's (the art marks now ask the album's release for a track story too, one more release call through the scheduler). The playing track is lit; a row plays the card from that track, as an album run. Nothing is drawn until the release is cached.
**Why:** The person, 2026-11-10: every other surface already shows a release's tracks, and the feed now plays album by album.
**Design system impact:** `kit/overview.html`'s feed stories gain the track list under Preview; push with `/sync-design`.

### 2026-11-10 · The feed plays album by album; digits play a track of it, < and > seek 10 s
**Surface:** Options page, the keyboard shortcuts block
**Was:** The digits row read "0 to 9 seek to 0 % to 90 % of the track"; no row for < and >.
**Is:** The digits row reads "1 to 9 play that track of the playing album" (same switch, same stored field). Above it a plain row, "Seek back or forward 10 s", shows "< >" in the key column's mono face, not a button: the keys are fixed. On the page, a digit plays that track of the playing album, drawer open or not. The feed's runs (the story list, the new-release tiles, the recommendations) walk each card's album the way the grids do: a card starts on its featured track (an album story) or on itself (a track story, played inside its album), the album's rest stands in the queue drawer ahead of the next card, → steps a track and ↓ a card. Opening the album drawer no longer queues anything: it is a view.
**Why:** The person, 2026-11-10: one way to move through music everywhere, no special case while the album view is open.
**Design system impact:** none.

### 2026-11-10 · Random joins the extension's orders, with ↻ for a reshuffle
**Surface:** Extension: the feed rail (`FilterRail`), the fan page's collection row (`CollectionControls`), the band page's row (development build)
**Was:** Every order ran both ways: the chosen row drew ↓ or ↑, and its hint said "Press again to reverse".
**Is:** Random is the last order on the rail and the fourth on the collection row, and sits between Bandcamp's order and Your scenes on the band page. Its chosen row draws ↻ in the arrow's place, its accessible name is "Random order", and the collection row's hint reads "Press again to reshuffle". On the feed the reshuffle waits for Rebuild, as a direction does.
**Why:** The person, 2026-11-10, after Random on the phone.
**Design system impact:** The kit's `FilterRail` and `Collection` order items gain `shuffle` (↻ and the reshuffle hint); push with `/sync-design`.

### 2026-11-06 · Random joins the feed's orders
**Surface:** Android app, the feed's sheet (`ui/Feed.kt`) and the car's feed
**Was:** Every order ran both ways, and the sheet said "tap again to reverse".
**Is:** Random is the last order. Pressed again it reshuffles, so the hint reads "tap again to reverse or reshuffle". The car lists it as a folder after By release date.
**Why:** The person, 2026-11-06.
**Design system impact:** Tide's order list (frame 06) has no Random; to draw.

### 2026-11-04 · A feed row's controls are a grid of four
**Surface:** Android app, the feed (`ui/Feed.kt`)
**Was:** Heart and share in a row, play centred under them.
**Is:** Heart and share over play and Add to queue, on the 48 dp grid. Only an album has the queue button, drawn with the player's `queue` icon, so it also says album; a track leaves that place empty. "Added to the queue" is the app's snackbar.
**Why:** The person, 2026-11-04: queue an album from the list, and see at a glance which rows are albums.
**Design system impact:** Tide's feed row (frame 05) has no queue control; to draw.

### 2026-11-04 · A playlist keeps its slot; a press on a feed row opens the album
**Surface:** Android app (`data/Playlists.kt`, `ui/Feed.kt`, `ui/FeedModel.kt`), the car
**Was:** An add moved that playlist to the front of the top three, so its check landed on slot 1. The artist's name on a feed row was a link. A track's row could open the lone track.
**Is:** Recency still picks the three, but they are drawn oldest playlist first, in the same order on the Playlists tab, the player and the car. A press anywhere on a feed row opens the album, with a track highlighted; the artist's name there is plain text, and stays a link in the album and the player.
**Why:** The person, from the car: pressing 2 checked 1. A link's 48 dp touch area took presses meant for the row.
**Design system impact:** none

### 2026-11-02 · Tide slice C as built, and the logo on the phone
**Surface:** Android app, slice C (`android/app/src/main/java/dev/bandpass/ui/Playlists.kt`, `Player.kt`, `Screens.kt`, `play/NowPlaying.kt`), the launcher icon and small icon (`res/drawable/ic_mark.xml`, `ic_launcher_*.xml`, `mipmap-anydpi/ic_launcher.xml`)
**Was:** Tide's frames 02 to 04, 09, 14 to 17, and README Open item "App icon: adaptive and monochrome layers from `brand/` are still to be drawn".
**Is:**
- **Playlists tab.** New playlist as an inline field with Create, then "On the player and in the car" (the top three, each with a drag handle and move actions), then "All playlists". A long press opens Rename, Put on the player (for a playlist below the three: it takes the third place and pins) and Delete; Delete asks first. Frame 09's drag from the rest into the three is the Put on the player item instead.
- **One playlist** is a page of its own: Play, the tracks with drag handles and remove, Rename and Delete under •••. A track that can no longer play is dimmed with "Unavailable" or "Play limit reached" in place of the artist, as the album's rows are, and is never queued.
- **The sheet** is Material's modal bottom sheet: New playlist, the playlists in the shared order with a divider after the third, a check on those that hold the track (all of an album's tracks for an album). It stays open; a press on a checked row takes the tracks out.
- **The player** draws the top three as name-only 56 dp pills, rose with a check when the track is in them, and ••• for the sheet; a pill's spoken label is its visible name, with "In this playlist" as its state. With no playlist, one "Add to playlist" pill. "Added to Road trip · Undo" is the app's snackbar, drawn inside the sheet while it is open; the latest add replaces the one before. A partly added album reads "3 of 12 already in it".
- **Lock screen and car.** The heart, then playlists 1 to 3 with the numbered icons, labelled "Add to <name>", or `check` and "In <name>". One list goes to every controller, since the car and the lock screen both read the platform session's actions; the phone's controls show the first two custom actions, the heart and playlist 1. Empty Owned and Wishlist tabs in the car say "Nothing here yet. Open it on your phone to read it."
- **Album and search track rows** carry an add-to-playlist button after the heart; the album header has Add album to a playlist.
- **The logo.** The adaptive launcher icon is the mark in ochre light (`#EF9F27`) on Ink (`#2C2C2A`), base 44 so its quarter-base clear space stays inside the 66 dp safe zone, with the mark as the monochrome layer for themed icons. The notification, the lock screen and the car's small icon are the mark drawn on the 24 grid with whole-pixel vertices. Home shows the mark in ochre light before the search field: the one place the UI draws it (Tide question 3).
**Why:** Slice C of `docs/specs/018-android-app/`; the person asked for the logo on the app, the lock screen player, the notification and the car (2026-11-02).
**Design system impact:** To draw: the launcher icon as drawn here (the designer may want a different ground than Ink), the sheet's and Playlists tab's states, and the playlist page, which Tide has no frame for. `Tide.mark` is a new colour constant for the mark only, from BRAND.md, not in `tokens.json`.

### 2026-11-03 · Share from the player
**Surface:** Android app, the player (`ui/Player.kt`, `res/drawable/ic_share.xml`)
**Was:** No way to send what is playing to anyone.
**Is:** A share button beside the heart opens Android's share sheet with "Title by Artist" and the Bandcamp page: the album when the track is an album's lead played from a row, the track when it was chosen or is a single. The same button sits beside every heart: the mini player, feed and Wishlist rows, a label's releases, an album and its tracks, search tracks. A row shares its album, a track row its track.
**Why:** The person, 2026-11-03.
**Design system impact:** A share icon, drawn here in the set's 1.8 stroke for the designer to redraw.

### 2026-11-03 · Rows say what kind of thing they are
**Surface:** Android app: feed rows (`ui/Feed.kt`), Owned cells and Wishlist rows (`ui/Collection.kt`)
**Was:** Only Wishlist rows said album or track.
**Is:** Feed rows lead their story line with "Album ·" or "Track ·". Owned cells carry a caption, and Wishlist's line starts with the kind: Album, Track, Subscription or Package. The feed's data knows only album or track.
**Why:** The person, 2026-11-03.
**Design system impact:** none to tokens; frames 05 and 07 gain a word.

### 2026-11-03 · The playing row is washed in the accent
**Surface:** Android app: the feed, My collection, artist and label pages, albums, playlists, search tracks, the queue (`Modifier.playingRow`, `ui/Common.kt`)
**Was:** Only the title turned rose.
**Is:** The whole row or cell carries a rose wash, `Tide.playingRow`, the accent at 20%, a step stronger than the 12% `accentTint` of an album's story highlight; TalkBack reads "Playing".
**Why:** The person, 2026-11-03: easy to spot in a list.
**Design system impact:** `Tide.playingRow` is a new colour, not yet in `tokens.json`.

### 2026-11-03 · The mini player scrubs
**Surface:** Android app, the mini player (`ui/Player.kt`)
**Was:** A 2 dp progress line along its bottom edge.
**Is:** A second row: the elapsed time, a 4 dp bar with a 12 dp thumb at a full 48 dp touch height, the track's length. It seeks by tap, drag and TalkBack as the player's scrubber does (one shared `Seekable`). Lists leave 48 dp more room at their ends and messages sit above it.
**Why:** The person, 2026-11-03.
**Design system impact:** The mini player is 108 dp tall, not `size.miniPlayer`'s 60; the token still sizes its top row. A straight scrubber joins the player's wavy one.

### 2026-11-03 · The player's cover fills the screen's width
**Surface:** Android app, the player (`ui/Player.kt`)
**Was:** A 250 dp cover (the `artPlayer` token), Tide's frame 02.
**Is:** The cover takes the screen's width less 12 dp each side, past the player's 24 dp margin, and never more than the height above the controls.
**Why:** The person, 2026-11-03.
**Design system impact:** `size.artPlayer` no longer sizes the player; frame 02 wants redrawing with the larger cover.

### 2026-11-03 · The mini player skips both ways; the story line's gap
**Surface:** Android app, the mini player (`ui/Player.kt`) and feed rows (`ui/Feed.kt`)
**Was:** The mini player had the heart and play/pause only; the feed's supporter count sat on the last avatar, since the avatars' overlap also pulled the text in.
**Is:** The mini player reads art, title, heart, previous, play/pause, next, each a 48 dp target, so a list can be skipped through without opening the player. The avatars overlap in their own row and the count stands 8 dp clear of them.
**Why:** The person, 2026-11-03.
**Design system impact:** none to tokens; Tide's mini player had no skip controls.

### 2026-11-03 · The player says what kind of track is playing
**Surface:** Android app, the player (`ui/Player.kt`)
**Was:** Nothing told an album's featured track, picked for the person from a feed or list row, from a single bought track.
**Is:** A caption line above the title: "Single track" for a one-track release, "Featured track · from an album" when the row's lead track was chosen for the person (feed, lists, Play all, the next releases of Play all), "From the album" for a track played from inside an album. The flag rides in the queue (`TrackRef.lead`) and survives a restart.
**Why:** The person, 2026-11-03.
**Design system impact:** none; the caption style above the player's title.

### 2026-11-03 · The player's playlist buttons, redrawn
**Surface:** Android app, the player (`ui/Playlists.kt` `PlayerPlaylists`)
**Was:** Left-aligned 14 sp names in pills of uneven look; ••• a bare icon.
**Is:** Three equal pills at 56 dp, the name centred in 16 sp medium; not added: a hairline outline on surface 1; added: rose with a check, the fill eased over 180 ms (a cut with animations off). ••• is a round button of the same height. With no playlist, one centred "Add to playlist" pill.
**Why:** The person, 2026-11-03: "looks janky".
**Design system impact:** none to tokens; the outlined pill is the chips' outline at the playlist button's size.

### 2026-11-03 · Names are links on the phone
**Surface:** Android app: the player, feed rows, My collection, a label's releases, search tracks, a playlist's tracks (`ui/Common.kt` `NameLink`)
**Was:** Only the album page's artist was a link; the player drew "artist · album" as one muted line.
**Is:** An artist's name opens the artist's page wherever a row names one. In the player the title and the album open the album and the artist opens their page, as feature spec item 12 asked. The text is drawn as before, so rows keep their height; the touch area is Compose's 48 dp around it, and the access check now measures touch areas.
**Why:** The person, 2026-11-03.
**Design system impact:** none to tokens; a muted name can now be pressed, with no underline or colour change (Tide draws links in the muted colour on the player already).

### 2026-11-03 · The car's lists: Play all, Play from here, and the feed's orders as folders
**Surface:** Android Auto (`android/app/src/main/java/dev/bandpass/play/Library.kt`)
**Was:** Feed, Wishlist and Owned listed releases that opened to their tracks; nothing played a list, and the feed had only the phone's order.
**Is:** Feed, Wishlist and Owned start with "Play all" (lead tracks down the list). A release opens to "Play from here" (its lead track, then the next releases') above its tracks. The Feed tab has three folders under Play all, By fans you follow, By supporters, By release date, each the feed in that order with the phone's range and filters. Owned and Wishlist read themselves when opened, "Reading your collection…" meanwhile.
**Why:** The person on the head unit, 2026-11-03: no play on the feed, no sorting, empty Owned and Wishlist. Android Auto lets a row either open or play, so a play button on the row cost the arrow; play got rows of its own instead.
**Design system impact:** none; Android Auto draws these lists.

### 2026-11-02 · The Android feed opens on the last seven days
**Surface:** Android app, the feed (`android/app/src/main/java/dev/bandpass/feed/Ranking.kt`)
**Was:** the default range was All, everything held (the 2026-11-01 entry below).
**Is:** the feed opens on 7d. A range the person chooses is still remembered; a selection saved before the change takes the new default, because the default range was never written.
**Why:** S1 on 2026-11-02: "1528 unheard" answered "what is new since yesterday" poorly. The person chose a week over the desktop's 24h.
**Design system impact:** none.

### 2026-11-01 · Tide slice B as built: the feed sheet, My collection, artist, label, Following, search
**Surface:** Android app, slice B (`android/app/src/main/java/dev/bandpass/ui/Feed.kt`, `Collection.kt`, `Band.kt`, `SearchScreen.kt`, `Screens.kt`)
**Was:** Tide's frames 01, 05 to 08, 10, 12 and 13, and the slice A entry below.
**Is:**
- **Feed.** The order button (accent on accent tint, as `.sort`) and a filters button on one row. The range segment sits on its own full-width row beneath them: four 48 dp targets do not fit beside the order at phone width. Five filter chips follow, each with what it alone keeps.
- **The feed's sheet** is a full-height page over the feed, not a half sheet. Its order is the desktop's four: Newest first, Bought by fans you follow, Supporters, Release date. Frame 06's Times bought and Price were dropped on the desktop at the person's request on 2026-09-08. It also has the range, the five filters, Who bought with All · None and Everyone else, and Reset in the header. Rebuild feed is filled once the order or range changes, and sits clear of the mini player. A range that reaches past what is held shows "Reading back · 3 of 45 days · Stop" in the sheet and on the list.
- **Default range is All**, so the feed shows everything held as slice A did; the desktop defaults to 24h. Superseded 2026-11-02: 7d.
- **Who bought names its fans**, from the feed's own `fan_info`, kept only while a held story names them. The story line still counts its buyers instead of naming them.
- **My collection** has Owned and Wishlist only; Playlists arrives with slice C. A list's order is chosen from a menu, not from a sheet as the feed's is. The count line says when the list itself is partial ("1,200 of 1,646 items read").
- **Artist and label.** The header is left-aligned with a 64 dp photo, not centred at 112 and 96 dp. A label's artists are a row of names, not avatars with See all. A release press plays that release. Play all starts the newest release and appends up to nineteen more lead tracks as their details load.
- **Not built:** the album's label link, because the release gives a label name, not its band id.
- **Home.** The search field opens search. Owned and Wishlist open My collection, their icons in the accent. Following is a row with its count, not frame 01's avatars and chevron.
**Why:** Slice B of `docs/specs/018-android-app/`. The person's desktop orders. The UX and access reviews of 2026-11-01: touch sizes, the accent sort button, Reset, the walk shown where it is chosen, and honest empty and partial states.
**Design system impact:** To draw next session: the full-height feed sheet's handle and scrim, a sort sheet for lists, the artist and label headers at Tide's sizes, a label's artist avatars, and Home's Following row. The rule that a segmented control moves to its own row before an option drops under 48 dp. None to tokens.

### 2026-10-31 · Tide slice A as built: a drawn gear, buyers counted not named, no playlist row yet
**Surface:** Android app, slice A (`android/app/src/main/java/dev/bandpass/ui/`)
**Was:** Tide's frames 01, 02, 05 and 11.
**Is:** Home carries a gear for the admin screen. Tide has none, so one is drawn in the set's 1.8 stroke (`ic_gear.xml`) for the designer to redraw. Home's Owned and Wishlist tiles show their counts and open nothing until slice B; Playlists and Artists & labels wait for slices C and B. The feed's story line counts buyers instead of naming one ("7 supporters · 3 you follow"), because buyer names are not kept on the phone. Rows show at most three buyer photos, followed fans first. The feed's header has Unheard only and Albums only; the order, range and other filters come in slice B. The player has no "Add to playlist" row and the album no add buttons until slice C. Back, the chevron and a swipe down on the upper half collapse the player, without the predictive peek, and the mini player opens it as a cut: the shared-element motion of README question 1 is not built yet. The wave on the scrubber is Material 3's own (1.5 beta), flat when animations are off.
**Why:** Slice A of `docs/specs/018-android-app/`, and the person's calls (the gear, Material's wave). Names would mean keeping other fans' names on the phone for one line of text.
**Design system impact:** One undesigned icon (gear) to draw. A names column on `feed_item` if the live pass misses the names. None to tokens.

### 2026-10-31 · Tide as specced in 018: heard replaces seen, a Following page, an admin screen, captions in muted text
**Surface:** Android app (`docs/specs/018-android-app/feature-spec.md`)
**Was:** Tide (`design/android/tide/`) as handed over: Mark all as seen in the feed sheet; Home's "Artists & labels" row with no screen behind it; no settings; the queue drawn only as an icon; unstreamable captions in `textDisabled`; an artist's label in the header.
**Is:** No "seen" on the phone: heard (a track played three seconds) is the only played state, with Unheard only on the feed, artist and label, and Mark all as seen is gone. Home's row is Following, a list of followed artists and labels with the orders Name, Followed most recently and Most recent release. A gear on Home opens an admin screen (pacing and pause with Reset, background refresh, playlist export and import, log out, version). The queue is a full-height sheet from the player. Unplayable rows dim the art and title but draw their caption ("Preorder", "Play limit reached") in `textMuted`. The artist header's label is the newest release's label. A feed result line, the player's source line and the playing track in the accent are kept from the frames.
**Why:** The person, 2026-10-31 (seen, Following, the admin screen with a gear); the UX review of 018 (`textDisabled` is 3.5:1 on the base and 2.7:1 on a sheet, too low for the line that says why a track cannot play; the queue and settings had no design); the host-page review (no endpoint gives an artist's label).
**Design system impact:** Tide gains three undesigned surfaces (Following, admin, the queue sheet) to draw in the next design session, and the rule that a reason caption is never `textDisabled`. None to the extension.

### 2026-10-31 · Bandpass for Android: direction Tide, a dark app of its own
**Surface:** Android app (new; personal, sideloaded, not the extension)
**Was:** No phone surface. The brand was set for a guest on bandcamp.com: Inter, ochre as the one accent and the marker of what Bandpass owns, no radius, light paper surfaces.
**Is:** Tide (`design/android/tide/`, from the Claude Design session answering `design/android/HANDOFF.md`): dark only; Bricolage Grotesque 400/500 for UI and IBM Plex Mono for numerals; one accent, rose `#F2B9A5`, for what can be pressed and what is the person's; ochre only in the mark and the app icon; generous radii; a fixed per-screen background of blue and yellow glows, a colour split, fine scanlines and noise. No bottom bar: Home is the hub, pages stack with predictive back, a floating mini player expands into the player. Seventeen frames, 48 dp touch targets, playlists that live only on the phone with a "top three" shared by the player, the notification and Android Auto. Built natively in Compose.
**Why:** The person, 2026-10-31: the app takes over the experience, so the guest constraints (ochre as ownership, matching the host's type) no longer apply.
**Design system impact:** A second, phone-only token set (`design/android/tide/tokens.json`) and 24 icons; the extension's tokens, kit and brand are unchanged. The brand's UI face and accent now differ by surface: `BRAND.md` still describes the extension only. Not designed yet: recommendations on the phone, the app icon's adaptive and monochrome layers.

### 2026-10-19 · Your scenes on band and label pages: 013's row above the grid
**Surface:** Host page (a band's or label's subdomain grid, development build only)
**Was:** The band page had no order control; the grid was always Bandcamp's order.
**Is:** 013's collection row sits above `ol#music-grid` with two orders: Bandcamp's order (the default) and Your scenes ("Closest to your scenes first", pressed again "Furthest from your scenes first").
- The grid's own cards move into scene order, taking the slots the cards held, so merch and hidden copies keep their places and every control on the cards keeps working.
- Bandcamp's order, switch-off or leaving puts every node back.
- The row says when the scenes are loading or did not load.
- The choice isn't kept between visits.
**Why:** Spec 017, the person's call: a label's catalogue sorted by their own scenes.
**Design system impact:** none (013's `CollectionControls` with two orders and no filters).

### 2026-10-19 · Your scenes: a fourth collection order in the development build
**Surface:** Host page (a fan page's collection row, development build only)
**Was:** The orders were Purchase order, Supporters and Bought by fans you follow.
**Is:** The development build adds **Your scenes**: "Closest to your scenes first", or pressed again "Furthest from your scenes first". The scores are the person's scene percentiles from the laptop. Items without a score sort last. When the scores don't load, the grid's heading says "your scenes did not load".
**Why:** Spec 016, the person's call: sort another fan's collection by the person's own co-purchase scenes, not by overlap.
**Design system impact:** none (the row's `orders` prop already takes a list).

### 2026-10-19 · Local: a fourth What in the development build
**Surface:** Host page (the Recommendations tab's rail, development build only)
**Was:** What offered Albums, Labels and Fans.
**Is:** The development build also offers Local. Build with it draws the laptop's own list as ordinary release cards, each with the local model's reason as its line ("you own 2 from this band", "new: first sold 9 days ago, 41 buys this week"). Taste and Seed stay on screen and do not apply. The store build is unchanged.
**Why:** Spec 015, the person's call: hear and buy from the laptop's recommender inside Bandcamp, measured as its own source.
**Design system impact:** `RecsControls` gains an optional `whatOptions` prop, defaulting to Albums, Labels and Fans. `GenerateSettings.what` gains `'local'` in `Recommend.d.ts`. To carry over on the next `/sync-design`.

### 2026-10-19 · Recommendation cards start on their lead track; New to me draws its own list under Albums
**Surface:** Host page (the Recommendations tab's release cards)
**Was:** A recommended album started on track 1. Under Albums, the New to me chip filtered the Albums list down to bands new to the person.
**Is:**
- A recommended album starts on its lead track:
  - the track most fans in the graph bought on its own;
  - then the album's featured track;
  - then track 1.
- The track list stays in album order, and the playing-row light shows where it started. A start past track 1 is said aloud ("Starting on track 3"), only on a fresh start, never on a resume.
- Under Albums, the New to me chip draws its own list, ordered by the co-purchase walk, and counts what it draws.
- One card in each page of twenty is a coin between two rankers. It looks like any other card.
- With the release budget spent, a press says so instead of "Loading the tracks".

**Why:** Spec 014, from the offline research (ml/research/FINAL.md):
- The lead track picks the track a fan goes on to buy more often: +7.1 points within an album.
- The walk finds new bands better than 012's order.
**Design system impact:** none (no token, component or prop contract changes).

### 2026-10-17 · Research: a fetcher switch and a data export on the options page, and the research dashboard
**Surface:** The options page, development build only; the local research dashboard (ml/dashboard, not shipped)
**Was:** Nothing.
**Is:** A "Research" section under the metrics: a muted paragraph, then a ground block with the ochre top edge holding the "Research fetcher in this profile" switch (off by default) and an "Export local data" button whose line says what it exported. The dashboard uses Bandpass's own tokens and fonts: ochre for the crawl (a tuner band for the rate on a log scale with the floor, the do-not-cross zone above the ceiling and a needle; Slower, Faster, Pause and Clear the ceiling; a bar a minute for the last hour, trouble in ochre-light), moss for the agents (All, Running and Finished, each agent's last message, opening in place).
**Why:** The person's ask, 2026-10-17: run and watch a long research loop.
**Design system impact:** none.

### 2026-10-15 · A fan's collection in any order: a row above the grid and Bandpass's own grid in Bandcamp's place
**Surface:** Host page (the collection tab of any fan's page, the person's own included); kit
**Was:** The collection tab was Bandcamp's grid in purchase order, twenty at a time; the row above it (`WishlistToolbar`) was removed on 2026-09-09 as counts nobody read.
**Is:** A row between the tabs and the grid, the grid's width, on our ground with the ochre top edge (`CollectionControls`): the mark, the orders Purchase order, Supporters and Bought by fans you follow as one radio group (arrow keys; the chosen order pressed again runs the other way, an arrow says which), the filter checkboxes with their solo counts in the mono face, the state line ("84 of 312 shown", "84 shown · 1,200 read of 3,918") and lines that carry one press each (Read all 3,918 to sort, Stop, Read the rest, Ask for the next 800, Clear filters, Try again), a polite live region. While anything but purchase order with no filter is chosen, Bandcamp's `#collection-items` (its grid and "view all") is hidden by one inline style and Bandpass's grid stands in its place (`CollectionFrame`): the ochre top edge, "Show Bandcamp's grid" and "Skip the grid" at its head, a hundred cards, "Show 100 more" at its end. The cards (`CollectionCard`) are Bandcamp's collection card measurement for measurement (230 px, at least 360 tall, 9 px insets, the 210 px art as a play button, the title 700 14/16 and "by artist" 12 px in the host's grey, the actions row in the host's blue: wishlist or "You own this", then buy now), the art's chip row and the extras filled by the fan page's own card machinery. No "New" ribbon. The row brings back zone B because it now holds controls that act. The card's actions row is always visible where Bandcamp's shows on hover only (hover-only fails the keyboard and touch), and its wishlist control, ours, sits in the host's blue because it stands where Bandcamp's own does. The block is a region named "Bandpass's collection grid" whose heading ("84 of 312, sorted by supporters, most first") takes focus on the swap; the followed-fans filter reads "Has a buyer you follow", apart from the order (renamed after the live pass; "Fans you follow bought it" still read as the order); the filter counts are ink, not ochre (contrast), and absent until something is read. The grid's heading is visible at its head, with a drawn focus ring. Bandcamp's grid is never swapped for an empty block: Bandpass's grid goes up only once items are held (live pass).
**Why:** The person, 2026-10-15: the wishlist treatment on any fan's page, and a fan's whole collection sorted and filtered by the feed's dimensions. The reviews settled the card's type (the host's, as the recommendation card's, so switching grids does not change the type under the eye), the ribbon, the focus moves and the skip link.
**Design system impact:** New `kit/Collection` (`CollectionControls`, `CollectionFrame`, `CollectionCard`, `.d.ts`); `HOST.cc*` in `theme.js` mirrored as `--host-cc-*` in `styles.css`; the card, an overview frame on the fan page's geometry and the reference group to add on the next `/sync-design`.

### 2026-10-15 · The supporters chip counts the fans you follow inside it, and is no button when it opens nothing
**Surface:** Host page (Bandpass's collection cards; any grid card without Bandcamp's collectors line)
**Was:** On the grids the supporters chip was always a button forwarding a press to Bandcamp's collectors link, a dead button where the card had none; no grid showed how many of the buyers the person follows.
**Is:** Where there is no collectors line to forward to, the chip is drawn as a named image ("55 supporters, 3 you follow") rather than a button; once a release's buyer list is known on Bandpass's collection grid, the chip carries the followed slice after the count rather than a fourth chip on the art, in a compact form ("2 986 · 11 you follow": no word, no plus) so it fits the 210 px art beside the heard chip; the long form overflowed the art and the heard chip covered the count (live pass).
**Why:** 013's UX review: a fourth chip would crowd the 2026-10-14 row, and a button that does nothing is worse than none.
**Design system impact:** `FeedMarks` (`StoryBadge` gains `name`: the drawn chip as `role="img"` with that label instead of `aria-hidden`; and `compact`); none to the brand.

### 2026-10-14 · Recommendation metrics on the development build's options page
**Surface:** The options page and the popup, development build only
**Was:** Nothing measured how the recommendation sources did once played.
**Is:** A "Recommendation metrics" section under Exploration: a muted paragraph saying how each figure is counted, then a table on the ground colour with the ochre top edge, one row per source ("Albums 012.1", "Labels 012.1", "Fans 010", "Bandcamp feed", "Elsewhere") and seven right-aligned columns (Albums, Listen, Full, Early skip, Wishlist, Cart, Bought), 13 px UI face, ochre rules; "Nothing played from a list in the last 30 days yet." when empty. The popup carries a "Recommendation metrics" link under Keyboard shortcuts, styled the same, opening the options page.
**Why:** The person's ask, 2026-10-14: to tell in the dev client whether a model change helps.
**Design system impact:** none.

### 2026-10-14 · What reads Albums, Labels, Fans; the popup carries the model's score
**Surface:** Host page (the recommendations tab's controls in the rail); the popup
**Was:** What offered Releases, Fans and Both, and Both interleaved a person card after every fourth release; the held-out score was kept in the record and drawn nowhere.
**Is:** What offers Albums (the default), Labels and Fans, three separate sources, one list each, no Both. Labels fills the feed with the top labels' records, three per label, each card reading "on <label>". Under the popup's Recommendations line, two muted lines in the UI face: "Albums model · recall@20 0.18 ±0.01 · @100 0.41 · 600 test fans", then "close fans 0.24 · you 0.31 (trained on) · reached 72 %"; "not scored yet" before the first scored build; Fans says it has no learned score.
**Why:** The person's call, 2026-10-14 (spec 012): the learned models replace the sources, and the person monitors them from the popup.
**Design system impact:** `Recommend` (`Recommend.jsx` `WHAT`, `.d.ts` `GenerateSettings.what`); none to the brand.

### 2026-10-14 (late) · The recommendation card plays as the feed's; owned tracks are marked in the card and the player
**Surface:** Host page (the recommendations tab's release cards, the player bar and its album drawer on every page)
**Was:** The card's play control was a 50 px square in the recommendations' moss fill, pause or play, with no chip; the track list lit nothing; a track the person owned inside a recommended album looked like any other, in the card and in the player (the drawer only disabled its cart).
**Is:** At rest the control is Bandcamp's own square (black at 75 %, the white 18 x 20 triangle, no radius); while the card is in the player it is the feed's light-ochre cover with the pause bars, or the triangle while paused, and the feed's "playing"/"paused" chip leads the art's top row before the heard chip. The card's track list lights the playing track and marks an owned track with the owned glyph after its title and no add. The bar carries the owned glyph after the title when the playing track or its release is the person's; the album drawer marks each owned row in a 20 px slot between the heart and the disabled cart, as the fan card's rows.
**Why:** The person's ask, 2026-10-14: a track they own played from a recommendation said so nowhere, and the recommendations should play like the feed (placement, colour, the playing indication).
**Design system impact:** `HOST` gains `playBg` and `playGlyph` (`theme.js`, `styles.css` `--host-play-bg`, `--host-play-glyph`, measured on the feed); `FeedMarks` exports `CoverGlyph`; `RecCard` gains `paused`; `WishlistExtras.trackStates` gains `owned`; `PlayerBar` gains `owned`; `AlbumDrawer` gains `ownedIds`; none to the brand.

**Design system impact** is the field that matters. It is the instruction to whoever updates the design system on its next sync. `none` is a valid value; a missing field is not.

## Log

### 2026-10-14 (night) · The playing chip leads the art's row, the same height as heard
**Surface:** Host page (the feed's story cards)
**Was:** A heard card in the player drew heard first, then the playing chip; heard stood 34 px tall, playing 32 px.
**Is:** Playing first, then heard (then the track count, when nothing plays); both chips share a 34 px min-height, the playing chip's content centred in it.
**Why:** The person's ask, 2026-10-14: the two chips side by side read as mismatched, and the playing state is the one to see first.
**Design system impact:** `FeedMarks` (`FeedMarks.jsx`: `NowPlaying` and `HeardChip` share a 34 px min-height; `.d.ts` comments on the row order); none to the brand.

### 2026-10-14 (night) · Range is the rail's first section
**Surface:** Rail (the feed tab)
**Was:** Filters, then Order, then Range, then Who bought.
**Is:** Range first, under the background row, its heading without a rule; then Filters (now with the rule above it), Order and Who bought.
**Why:** The person, 2026-10-14: the range is the most important choice to understand and set; it decides how much of the feed everything else works on.
**Design system impact:** `FilterRail` (`FilterRail.jsx`: section order); none to the brand.

### 2026-10-14 (night) · The band page's play control stays bottom left while the card plays
**Surface:** Host page (the band page's cards)
**Was:** The play control sat at the art's bottom left; once the card played, the cover with a scrim and a centred pause square took its place.
**Is:** The same square stays at the bottom left, turns into pause while the card plays and back to play when paused, and stays drawn while the card is the one in the player; no scrim, no centred cover on the band page. The other grids keep their cover.
**Why:** The person, 2026-10-14: the button started at the bottom left and jumped to the centre.
**Design system impact:** `ArtPlay` gains `playing` (`.jsx`, `.d.ts`); none to the brand.

### 2026-10-14 (evening) · The band page after its first live look and the review round
**Surface:** Host page (a band's or a label's own page; every grid's cards for the colour fixes)
**Was:** The featured releases above the grid were left as Bandcamp drew them; Bandpass printed "by <artist>" under Bandcamp's own artist line; an owned or preorder card lost its cart row with no word; the art host sat inside Bandcamp's link, so a press on our play control or pause cover also opened the album page; the filled cart control and the hovered buy drew the band's light text on our ochre; the price picker never took its dark form on a dark host.
**Is:** The featured releases are cards like the rest, the art plays and the extras sit under them at their own width. No second artist line. "You own this" or the preorder line stands where the cart row would. The art host is the card's, beside the link, over the art's box. Our ochre fills carry our ink on every band; the picker reads an `rgb()` ink. An unstreamable row fades its duration with its title. A release with nothing to stream gets no play control.
**Why:** The person, live pass 2026-10-14: the featured albums must get the treatment; the duplicated artist line was seen live; the rest from the UX and host-page reviews.
**Design system impact:** `WishlistExtras` (`.jsx`: ink on the filled controls, `lightInk` reads `rgb()`, the faded duration); the art-host placement beside a host link is the band page's convention; none to the brand.

### 2026-10-14 · A heard chip on every card, one row along the art's top edge
**Surface:** Host page (the feed's story cards, the wishlist and collection grids, discover, the recommendation cards, the band page)
**Was:** No card said whether the person had heard it; the feed's Unheard filter hid stories but drew nothing. The wishlist's supporters chip sat at the art's top left; the feed's row held the playing chip or the track count.
**Is:** A release the person has played (three seconds, in the Bandpass player or in Bandcamp's own on the feed or on the release's page) carries a chip of our light ochre with the glyph in ink at 24 px, headphones with a check between the cups, no text, named "Heard", inert (the person, later the same day: twice the size and in Bandpass's colours so it stands out on the art; ochre here is a Bandpass mark on host art, an exception to the bare ink chip of tier 3). The person's call the same day: a bare headphone reads as "playing now"; a check alone would be the owned mark. The art's top edge is one row on every surface: heard at the left end, then the playing chip or the track count; the supporters chip moves to the right end on the wishlist. Mark all as seen draws nothing.
**Why:** The person's ask, 2026-10-14: digging through a label's four hundred releases, every cover looks new; the mark must be the same everywhere.
**Design system impact:** `Glyphs` gains `IconHeadphones`; `FeedMarks` gains `HeardChip` (`.jsx`, `.d.ts`, `card.html`); `Recommend`'s `RecCard` gains `heard`; the art's chip-row convention (heard first) is new; none to the brand.

### 2026-10-14 · The band page: a drawn play control on host art, a narrow card, unplayable rows greyed
**Surface:** Host page (a band's or a label's own grid on its subdomain; the wishlist, collection and discover cards for the rows)
**Was:** Bandpass took over host play controls Bandcamp drew (the feed's, discover's); it had never claimed a host navigation link. The extras were sized for a 212 px column. A track Bandcamp does not stream looked like any other row on the cards.
**Is:** On the band page the art, Bandcamp's link to the album page, plays the release on a plain press; a press with a modifier, a middle press and the title still open the album page. Bandpass draws its own control for it: the cover's 44 px light-ochre square with the play glyph at the art's bottom left, named "Play <title>", drawn on hover, on focus within the card and always on touch, the pause cover while the card plays. A card under 200 px wide takes a narrow variant of the extras: the row's end slot 40 px, the list 104 px, "View cart" free to wrap. A track without a stream is faded to 40 %, named "<title> can't be played", inert, its buy kept, on every grid's cards as in the album drawer.
**Why:** The person's ask, 2026-10-14: the wishlist and discover treatment on artist and label pages, tracks visible, playable and buyable, unplayable tracks greyed; the reviews: a takeover of a link must be announced, reachable by keyboard and must not eat the new-tab gesture.
**Design system impact:** `FeedMarks` gains `ArtPlay`; `WishlistExtras` gains `narrow` and `tracks[].streamable`; the marker tiers gain a case not drawn before (a host navigation link captured as a play control, announced by our own control); none to the brand.

### 2026-10-14 · A card reads playing whichever of its album's tracks plays
**Surface:** Host page (the feed's story cards and sidebar tiles, the recommendations, the wishlist, collection and discover grids)
**Was:** A card lit only when the player's story key was its own. A queued track of the album whose stream was not in memory played as a stray track (`t<id>`), so the card that started it went dark; an album's card never lit for a track of it played from another card or the queue.
**Is:** A card lights for the card the play came from, the playing track's own card, and its album's card whatever track of the album plays; pressing a lit card pauses. A queued track of the playing album is fetched inside that album, so its card stays the context.
**Why:** The person's report, 2026-10-14: the album was playing and its card showed no play state.
**Design system impact:** none.

### 2026-10-07 · A track with no audio is disabled in the album drawer
**Surface:** Host page (the player's album drawer)
**Was:** Every track row read "Play <title>" and a press on one Bandcamp does not stream skipped it with a note.
**Is:** A track without a stream (a pre-order's, an unavailable one) is faded at 40 %, named "<title> can't be played", aria-disabled, no hover fill, and its press does nothing; its heart and cart stay.
**Why:** The person's ask, 2026-10-07: a row that cannot play should not invite the press.
**Design system impact:** `AlbumDrawer` (`AlbumDrawer.jsx`, `.d.ts`: `tracks[].streamable`); none to the brand.

### 2026-10-07 · The order rows run both ways
**Surface:** Host page (the feed rail's Order section, the receipt)
**Was:** Five orders, one direction each: newest, most supporters, newest release.
**Is:** The chosen order row carries a small ochre arrow after its label (down in the order's own direction, up reversed) and its accessible name says the direction ("Supporters, fewest first"); pressing the chosen row again flips it; the receipt reads "Reordered by fewest supporters first". Not stored: every load starts the order's own way.
**Why:** The person's ask, 2026-10-07: to see the least supported and the oldest releases without a separate control; the press-again gesture keeps the section five rows.
**Design system impact:** `FilterRail` (`FilterRail.jsx`, `.d.ts`: `orderReversed`, `orders[].names`; `Opt` gains `name` and `arrow`); none to the brand.

### 2026-09-15 (evening) · The fan card's list: ten rows, its own heart and cart per row, the glyph after the title
**Surface:** Host page (the recommendations tab's person cards, the player's album drawer); the popup
**Was:** The whole list of a fan's purchases at full height; the album glyph between the number and the title, so the titles did not align; a row played and nothing else; the popup carried "Off, a price picker opens beside every cart control" under Buy at the minimum.
**Is:** The list shows ten rows and scrolls for the rest, Load 20 more at its end; the glyph follows the title, before "by <artist>"; each row carries a heart and a cart in the wishlist card's compact rhythm (28 px rows, 32 px icon slots), the cart kept but disabled on an owned or unpurchasable item so the rows look alike (the album drawer's track rows the same), an owned item marked with a check glyph in a slot of its own between the heart and the cart, the slot empty otherwise (night), the cart waiting while the release is asked for its price, the picker under the row when "Buy at the minimum" is off; the popup's explainer is gone, the switch's name says it.
**Why:** The person's ask, 2026-09-15 evening: the list was too tall, the titles misaligned, and the rows should buy and wishlist like the lists on the wishlist and discover cards; the popup line read as a debug note.
**Review round (2026-09-15 night, before 2.2.0):** a row's name reads "Play <title> by <artist>, album" so the glyph is announced; the icon slots are 44 px wide, the glyphs in the card's text ink, the hover the accent's passband, the playing row the passband; a known release without a price is unavailable too; a card whose reason counts no fan reads "Close to what you buy."; the rail's failure line says "Could not build. Try again" and nothing more (the schema path stays in diagnostics).
**Design system impact:** `FanCard` (`Recommend.jsx`, `.d.ts`: rows gain `wishlisted`, `wishlistBusy`, `cartState`, `owned`; `pricing`, `onWishlistItem`, `onCartItem`); `Glyphs.jsx` gains `IconOwned`; `AlbumDrawer` keeps a disabled cart on a track without a price; the compact row precedent from `WishlistExtras` now applies on a host story card too; none to the brand.

### 2026-09-15 · A fan card lists their purchases; the play is the list
**Surface:** Host page (the recommendations tab's person cards)
**Was:** A line "Play queues 20 of their recent purchases"; Play started a run of their page items with nothing to see; "buys from 6 of your labels and 14 of your bands · 3,918 items".
**Is:** Their recent purchases as rows in the card, numbered, in the host's list rhythm, a record marked with an album glyph (announced "Album"), the playing row lit; a row plays the run from that item (an album plays its featured track; Next goes down the list while the album drawer is closed and through the album while it is open, as everywhere); the last row reads "Load 20 more" and asks their page for twenty more (one call, a larger first page, bounded at a hundred); the queue line is gone; the line reads "buys from 6 of your labels and 14 of your artists · 5 in common · 3,918 items".
**Why:** The person's ask, 2026-09-15: the list is the thing they want to see and pick from.
**Design system impact:** `FanCard` (`Recommend.jsx`, `.d.ts`: `items`, `canMore`, `moreBusy`, `onPlayItem`, `onMore`); `Glyphs.jsx` gains `IconAlbum`; none to the brand.

### 2026-09-15 · A "New to me" filter in the recommendations tab
**Surface:** Rail (the recommendations tab's filters)
**Was:** Two filters, Purchasable and Albums only.
**Is:** A third, New to me: hides releases by bands the person already buys from (the collection summary's band ids) or follows (the page's follow map), with its count; persisted with the other two; reset with them.
**Why:** The person's ask, 2026-09-15: the top of the list leaned on labels and bands they already know.
**Design system impact:** none (a row in the existing filter list).

### 2026-09-15 · The recommendations panel loses its implementation lines
**Surface:** Rail (the recommendations tab's controls), the feed receipt on the Fans like you order
**Was:** "Of 100 purchases held back, 9 came back in the top 100" with a "How this is scored" disclosure under the built line; "Every purchase seeds the walk; the wishlist at half weight" under the Seed control; the same score sentence in the feed's receipt on the Fans like you order.
**Is:** None of them. The built line and the early line stay; the score stays in the result record.
**Why:** The person, 2026-09-15: no implementation detail in the UI.
**Design system impact:** `RecsControls` (`Recommend.jsx`) loses the score row and the seed hint; none to the brand.

### 2026-09-15 · The recommendations receipt says where the model runs and what the data is for
**Surface:** Host page (the recommendations tab's receipt)
**Was:** "Everything on this page was generated by a model trained only on your activity".
**Is:** "Everything on this page was generated by a model trained only on your activity and in your browser. No data ever leaves your device or is used in anything other than your recommendations."
**Why:** The person's call, 2026-09-15: the sentence carries the privacy promise where the person reads it.
**Design system impact:** none (the `FeedReceipt` message prop carries the line).

### 2026-09-14 · Recommendation cards say their source; the fan line counts labels and bands; the rail's status counts bands
**Surface:** Host page (the recommendations tab), rail
**Was:** Every card read "N fans who own M of yours" under "Fans like you bought this."; a fan card read "owns 23 of yours · 3,918 items"; the status counted fan pages alone.
**Is:** The reason is one of four short forms by source: "more from <band> · 3 fans like you", "on <label> · 1 fan like you", "3 fans like you", "Shares tags with 12 of yours" ("more from <band>" alone for the person's own band with no fan behind it); the story line follows the source, "Close to what you buy." for a card only tags back, which draws no supporters note and no thumbs; the note's separator before a reason that carries its own middot is an en space, and the reason wraps at the column's width (no title attribute: content never sits in an attribute, 009 AC-18); the fan line reads "6 of your labels and 14 of your bands · 3,918 items", a zero term dropped; the status row adds "· 412 bands · 96 labels" and a line of its own: "Bands last asked 2 h ago", "No band asked yet · reasons improve after the next pass" or "Bands: daily limit reached · resumes in 6 h"; a band-sourced card without its release call notes "Not yet judged · the price comes with the tracks".
**Why:** Spec 010 (the person's call, 2026-09-14): the model scores at the band level, so the cards can say where a recommendation came from.
**Design system impact:** `Recommend.jsx` (`RecCard.story`, `RecsControls.bandsLine`, the graph counts), `Recommend.d.ts` (the example strings), `FeedMarks.jsx` (`SupportersNote`'s separator and wrapping reason); none to the brand.

### 2026-09-14 · One card per item in the feed
**Surface:** Host page (feed)
**Was:** An album announced by the artist and then bought by a fan, or bought by two fans, was two or three cards.
**Is:** The latest story stands and the others hide, in every order including Bandcamp's own; the receipt reads "· 2 duplicates hidden" and appears for that alone when nothing else is on.
**Why:** The person's ask, 2026-09-14 evening.
**Design system impact:** `FeedReceipt` gains `duplicatesHidden` (`FeedMarks.jsx`, `.d.ts`).

### 2026-09-14 · The bar's open button keeps its place; the pills have full names; recommendation cards count supporters from the buyer list; an album story reads Queued
**Surface:** Host page (player bar, feed cards, recommendations cards)
**Was:** "Open on Bandcamp" appeared only with a link, so the transport shifted about 50 px between a card's track and a restored one, and a press landed on the wrong control; "Albm" and "Que" had no full name for a reader; every recommendation card read "0 supporters" (the graph's item count, a fan page's); an album story's Queue control never read "Queued" (the queue holds track keys).
**Is:** The open button is always drawn, disabled without a link; the pills are named Album and Queue; a card shows the larger of the item's count and its buyer list's total; the queued keys cover a track and its album.
**Why:** Usability run 2, 2026-09-14 evening.
**Design system impact:** `PlayerBar.jsx` (the open button's disabled state, the pills' labels); none to the brand.

### 2026-09-14 · The release round: the picker's manners, the bar's picker row, the Follow name, the popup's switch, the store name
**Surface:** Host page (price picker, player bar, album drawer), popup, the store listing
**Was:** The picker's label and Add chip in the uppercase micro style, the amount in the mono face, Less disabled one step above the minimum, one-unit steps in every currency, focus lost on close, the same paper block on discover's black cards; the bar's picker drawn over an open drawer's last rows; the Follow button named "Follow" while following; the popup's "Buy at the minimum" switch between the recommendations line and Forget, unexplained; the store name "Bandpass on Bandcamp".
**Is:** Sentence case in the UI face with tabular figures; Less disabled only at the minimum; a hundred-unit step in currencies without a minor unit; focus back to the control that opened the picker; the picker on ink when the card's palette has light ink; with a drawer open, the picker takes a row of its own under the drawer; "Following <artist>" when pressed; the switch below the Forget block with one line under it; a set-price release never offers the picker; the name "Bandpass - Bandcamp digging tools" (the person's call), summary "A better player, filters, navigation and recommendations".
**Why:** The UX review of 2026-09-14 evening; the person's naming call for the public release.
**Design system impact:** `PricePicker` (`.jsx`, `.d.ts`), `PlayerBar.jsx`, `AlbumDrawer.jsx` (min-height on the row buttons), `WishlistExtras` (`setPrice`, the dark picker); BRAND.md's Naming and legal line. The mono-money question is closed the kit's way: money is UI type with tabular figures, mono stays for audio data.

### 2026-09-14 · The price picker's amount is a text field, the currency sign outside it; the grids' bars reach parity with the feed's
**Surface:** Host page (price picker everywhere; the wishlist, collection and discover bars)
**Was:** The picker showed the amount as text between Less and More. On the grids the bar posted the minimum whatever the setting, a single track's album drawer had no cart rows and did not load until opened, and a cart add left no note on the bar.
**Is:** The amount is a text field (`Amount in <ISO>`), the sign drawn beside it so nobody types one; a typed value commits on blur or Enter and never goes under the minimum. On the grids the bar asks the price when Buy at the minimum is off, the drawer's rows price from the loaded album, the album loads the moment its track plays, and an add notes "Added to your cart · $x" as on the feed.
**Why:** The person: type the price directly, no currency to type; "I want parity with feed."
**Design system impact:** `PricePicker` (`.jsx`, `.d.ts`): the field and the sign; none to the brand.

### 2026-09-14 · The player bar is the same on every page: Album pill and drawer, Follow, the heart, on the grids too
**Surface:** Host page (wishlist and collection grids, discover)
**Was:** The grids' bar had no Album pill (the cards carry the tracks), no Follow control (no page data names the followed bands), and discover's heart did nothing.
**Is:** All three bars draw the same controls: heart, Follow, cart, open, Albm, Que. The album drawer opens with its hearts and cart rows, and expands the current album ahead of the run while open, as on the feed. Follow on the grids starts as not following until a press answers (the feed's own fallback for a band outside its page data); the follow list itself is 008's.
**Why:** The person: "generally the players between the pages should be similar."
**Design system impact:** none to the kit; `PlayerBar.d.ts`'s `albumDrawer` note in `src/player/bar.ts` updated.

### 2026-09-14 · The Que pill carries no count
**Surface:** Host page (player bar, every page)
**Was:** "Que · 12", queued plus what the run has next.
**Is:** "Que".
**Why:** The person: the number is not needed; the drawer shows the queue.
**Design system impact:** `PlayerBar` loses the `queueCount` prop (`.jsx`, `.d.ts`, the demos).

### 2026-09-14 · The recommendations panel loses the queue's line, the popup loses the model's stage line
**Surface:** Rail (recommendations tab), popup
**Was:** "Queue: 12 waiting · last: a release, ok" under the panel's status; "Model: sent to the offscreen document (…) · 13 s ago" under the popup's recommendations line.
**Is:** Neither is drawn. The queue's state stays in the popup's job row; the model's stage marker stays in storage for a debugging session.
**Why:** The person: debugging artifacts. Both were added during the 2026-09-10 and 2026-09-14 live debugging.
**Design system impact:** `RecsControls` loses the `queue` prop (`Recommend.jsx`, `.d.ts`).

### 2026-09-14 · A price picker beside every cart control, behind one popup switch
**Surface:** Popup; the player bar and its album drawer; the wishlist, collection and discover cards; the recommendation cards
**Was:** Every cart add posted the item's minimum.
**Is:** A popup switch, "Buy at the minimum", on by default. Off, every cart control opens a small block beside itself before anything posts: the mark, the item's name where the control is not beside it, Less and More stepping one unit of the currency and never under the minimum, the amount in the mono face, "Add · $9" filled, Cancel underlined; Escape cancels and focus lands on Add. On our ground with the ochre top edge; on the bar's ink in its dark form, above the actions.
**Why:** The person, 2026-09-14: pay more than the minimum without leaving the page, and the extra press only for those who want it.
**Design system impact:** New kit component `PricePicker` (`kit/PricePicker/`, with `card.html`); `WishlistExtras` gains `askPrice` and its two callbacks carry an `amount`; `PlayerBar` gains `pricePicker`; `RecCard` gains `askPrice` and `track.onAdd(amount)`. Sync on the next `/sync-design`.

### 2026-09-14 · The album drawer: a heart per track, no Queue all, and the drawer itself decides what Next means
**Surface:** Host page (the player's album drawer, all pages)
**Was:** The drawer's header carried "Queue all"; rows had play and cart only; Next always moved to the next card, and hearing the rest of an album meant Queue all or pressing its first track.
**Is:** Each row carries the track's own heart (Bandcamp keeps a track in the wishlist under its own key, probed live 2026-09-14), filled and pressed when wishlisted. Queue all is gone: the first track pressed queues the rest. While the album drawer is open, the current album's remaining tracks sit ahead of the run, so Next steps through the album and the last track hands over to the next card; closing the drawer takes those back and Next is card to card again. A new card starting with the drawer open expands the same way.
**Why:** The person, 2026-09-14: wishlist per track; the drawer open should mean "I am listening to this album"; Queue all was redundant.
**Design system impact:** `AlbumDrawer` loses `onQueueAll`, gains `wishlistedTrackIds` and `onWishlistTrack` (a 44 px heart button per row in the cart button's idiom); the player's `expand` command and the queue item's `auto` flag are technical. Sync on the next `/sync-design`.

### 2026-09-11 · Review round on the recommendations: Undo in the rail, Building said, the heading hidden, the row in one idiom
**Surface:** Host page (the recommendations tab: the rail and the cards); popup
**Was:** Undo sat in a slot at the top of our feed, off-screen for a card low in the list; a build over an existing feed showed only "Cancel" in the footer and "Loading more" at the list's end; Bandcamp's "Fan Activity" heading stayed above our cards and labelled them; the track list inside a moss card kept ochre on its playing number, buy control and underline; the person card's row used the kit's Inter actions beside the release card's host row, and its Play was natively disabled; the rail said nothing when Background fetching was off; a page that could not take our feed left the tab selected and moss over Bandcamp's stories; the queue line printed item keys; the popup offered Forget before the switch had ever been on and named a budget that was not the budget.
**Is:** Undo is the rail's own row ("Removed. Undo in the rail"); the status reads "Building the feed…" while a build runs and the list's end stays quiet under an existing feed; the heading hides with the list and comes back with it; the track list follows the card's accent; both cards' rows use the host's action idiom (Follow in the host's blue, Not for me and Add track ours), Play reads aria-disabled with "Nothing to play yet"; "collecting needs Background fetching on" in the rail; a failed mount falls back to the Feed tab and says "Recommendations could not draw on this page"; the queue line says "last: a release, ok"; Forget appears once the switch has been on and the popup's number comes from the config.
**Why:** The UX and security reviews of 2026-09-10 night, before the merge.
**Design system impact:** `RecommendFeed` loses `undo` (the rail's `undo` row carries it); `RecsControls` renders the generating state; `WishlistExtras` reads `accent()` for its ochre; `FanCard`'s row is `HostAction`; the two orphaned comments in `FilterRail.d.ts` are gone. Sync on the next `/sync-design`. Kept as the person's call: the Follow link and the stamp at the host's `#ccc`.

### 2026-09-10 · The story's item title is 14 px, not 12
**Surface:** Host page (the recommendation cards)
**Was:** `HOST.item` / `--host-item` read 700 12px/14px, measured on the sidebar's new-release h3, so our card's title sat smaller than the feed's.
**Is:** 700 14px/16px: the story's `.collection-item-title` is 1.1667em bold on the 12 px base. The artist line stays 12 px and links to the band's page.
**Why:** The person, with the two feeds side by side.
**Design system impact:** `HOST.item` and `--host-item` corrected; the feed reference's anatomy row for the item title should read 14px/700 on the next sync.

### 2026-09-10 · A track recommendation's row: Bandcamp's buy now, our Add track, no list
**Surface:** Host page (the recommendation cards)
**Was:** Every recommendation drew the track list under the art, a one-row list for a track; buy now in the row added the release to our cart.
**Is:** Buy now is Bandcamp's own link to the item's page, in the row's type and blue, and takes over nothing. A track recommendation draws no list; its row carries our "Add track $2" (ink, the moss underline; then "Adding…", "In cart"; "You own this" in 400) beside buy now. An album keeps its list, whose per-track controls add a track to the cart.
**Why:** The person, on one-row lists: those are track recommendations; "add the buy track button to the row with buy now, don't take over buy now".
**Design system impact:** `RecCard` gains `track` and `artistUrl` (the artist line links to the band's page, the item page's origin, in the host's colour with no underline) and its buy now became `BuyNowLink` to `itemUrl`; `extras` no longer drives the row; the card.html example follows on the next sync.

### 2026-09-10 · A card's track list is as tall as its tracks, under the cap
**Surface:** Host page (the recommendation cards; the wishlist grid's extras share the component)
**Was:** `WishlistExtras` fixed its track list at 130 px, so a single track sat over 100 px of nothing.
**Is:** 130 px is the cap; a shorter list takes its content's height and a longer one scrolls inside it.
**Why:** The person, on a one-track release in the recommendations.
**Design system impact:** `WishlistExtras` `listHeight` means the cap; its `.d.ts` says so.

### 2026-09-10 · The recommendation card's sidebar is the band's own photo; a receipt line above the recommendations
**Surface:** Host page (feed: the story column and the rail in the Recommendations tab)
**Was:** The card's sidebar carried the Bandpass mark where Bandcamp draws the actor's avatar; nothing above the cards said where the page came from; the rail's status named the pass only.
**Is:** The sidebar shows the release's band photo (42 px, from the release call; a blank box in the host's rule grey until it lands, and for a person card, whose photo the graph never keeps), with the host's Follow / Following link under it (11 px, #ccc, underlined #999 on hover). Never the mark: the work is theirs. Above "Fan Activity", through the Feed tab's own receipt mount and in its toast frame, a line in moss reads "Everything on this page was generated by a model trained only on your activity", so the two tabs open the same way. The rail's status gains the queue's own line ("Queue: 12 waiting", "Queue paused · retrying in 4 min", "Queue: done for this hour · 10 min").
**Why:** The person: "we don't want to take credit for someone else's work"; "switching between the pages is more seamless"; the tracks and thumbs were not arriving and nothing in the tab said why.
**Design system impact:** `HOST` gains `sidebarFollow` (mirrored as `--host-sidebar-follow`); `RecCard` gains `avatarUrl` and `follow`; `RecsControls` gains `queue`; `FeedReceipt` gains `message` and `accent`, and its whole toast frame follows the accent (ground, hairline, mark), so `RECS` gains `ground` (`--bp-recs-ground`, #F5FAF7); the queue line carries the last task's outcome. Sync on the next `/sync-design`.

### 2026-09-10 · The recommendation card's row, supporters and footer as Bandcamp draws them
**Surface:** Host page (feed: the story column in the Recommendations tab)
**Was:** The card's actions row mixed the host's blue buy now with our Inter text actions on a different baseline; "supported by" held two lines of text and no thumbs; the footer read "recommended · 184 supporters"; the first card touched the "Fan Activity" heading.
**Is:** The actions row is the host's `.collect-item` row: 14 px 700, buy now and wishlist in Bandcamp's blue with the heart glyph (outline, filled "in wishlist"), the host's `#bebebe` dot between; Not for me is ours in ink with the moss underline, the way Queue sits in that row on Bandcamp's own cards; no price in the row. Under "supported by": our note (the mark, the count in the mono face, the reason) as on Bandcamp's cards, then the first six supporters' thumbs at the host's 28 px in its rhythm with more... to the item. The footer carries "tags: " and the tag links in the host's blue, from the release call, and reads "recommended · N supporters" until they load. The list starts the host's 20 px under the heading and the cards sit 20 px apart.
**Why:** The person, after the fourth live look, with Bandcamp's card beside ours: the row, the supporters and the tags read differently. The thumbs need what the buyer list carries (image ids, slugs, names); they stay in the page session only, never in storage.
**Design system impact:** `HOST` gains `storyGap` (20) and `thumb` (28), mirrored as `--host-story-gap` and `--host-thumb`; `RecCard` gains `thumbs` and `tags`, draws `FeedMarks.SupportersNote`, and its row items are host-styled (`HostAction`) rather than the kit's `Action`; `Glyphs.IconHeart` joins the card. Sync on the next `/sync-design`.

### 2026-09-10 · The recommendation cards are Bandcamp's story card, measurement for measurement; the moss edges the only tell
**Surface:** Host page (feed: the story column in the Recommendations tab, the rail's footer and status)
**Was:** The evening's story-shaped cards approximated the host's frame (the sidebar, the white card, the art, the host's type) with our own rows around it and an "Open on Bandcamp" link; the play control lagged the player by seconds; Build feed was enabled only when a setting had changed; the rail's status counted only this tab's own pass.
**Is:** `RecCard` and `FanCard` are drawn on the host's story anatomy from `research/feed`: the 50 px sidebar with the mark in the avatar's 42 px box, the 595 px card with the host's 7 x 12 px tail (in the accent, since it hangs on the moss edge), the 14 px story line with the actor in 700 and the 11 px stamp, the 300 px art with the 50 px play control 8 px in from its corner (our fill, no radius), the item title 700 12/14 linking to the release and "by artist" under it, "supported by" 30 px to the right holding our reason and the count, the actions row with the host's `#bebebe` dot (buy now in the host's blue through our cart callback, Wishlist, Not for me), the track list under the art, and the 35 px footer in the tag row. The 1 px edge and 3 px left edge in moss are the only difference. The play control flips at the press and follows the player's view; Pause on the playing card pauses. Build feed is always live: every press rebuilds on the graph as it is now and starts the feed again from the first twenty. The status row follows the shared pass record every three seconds, so its counts move in every tab.
**Why:** The person, after the third live look: "style the card like Bandcamp does, just add a border"; a still count read as a stuck pass; a rebuild on today's data is the same press as a build, so one always-live control rather than a second refresh control (the refresh glyph added for it is removed).
**Design system impact:** `HOST` in `theme.js` gains `dot`, `artOutline`, the font shorthands `story`, `item`, `meta`, `stamp`, `action`, `deetsHeader` and the story's inner measurements (`avatar`, `bodyPadY`, `titleGap`, `artGap`, `colGap`, `play`, `playInset`, `tailW`, `tailH`, `actionsGap`, `footerH`), each mirrored as `--host-*` in `styles.css`; `RecCard` and `FanCard` gain `footer` and `RecCard` loses its open link (`itemUrl` links the title); `WishlistExtras` draws its artist line only when `artist` is given; `Glyphs.IconRefresh` removed; `kit/Recommend/card.html` rewritten to show the card beside the snapshot's own markup. Sync on the next `/sync-design`.

### 2026-09-10 · Recommendations are a second feed behind a tab, in moss, not a block above the feed
**Surface:** Host page (feed: the rail, the story column); popup
**Was:** The recommendations block above Bandcamp's story list with a rail row and a panel (the morning's entry below); two popup switches.
**Is:** The rail gains a tab row, Feed and Recommendations, only while the one Recommendations switch is on. In the Recommendations tab the rail's accent turns from ochre to moss (`--bp-recs` #3D7A57, with light, passband, hairline and rule variants mirroring ochre's), Bandcamp's story list is hidden and our own feed takes the column: release cards as before and smaller person cards (page link, what they own of yours, Play queuing their purchases as a run, Follow, Not for me), every card with a 1 px moss edge, twenty a page as the person scrolls. The mark stays ochre and the player keeps its colours: the colour of the rail and the cards is the sign of which source the feed shows. The tab's controls are What, Taste, Seed (All, Last 30 days, Last 90 days, also the Recent window), the exploration and status lines, Hidden · Clear, and the filters that apply; Build feed sits in the footer where Rebuild feed sits in the Feed tab.
**Why:** The person, after the first live pass: the person must know at any point which feed they are looking at, so the source is a tab and a colour, not a block; one switch, since collecting and showing are one decision; the seed window is the recency; a feed loads as it scrolls, so no count.
**Design system impact:** `theme.js` gains `RECS`, `accent()` and `setAccent()`; `styles.css` gains `--bp-recs-*`; `FilterRail` gains `tabs`, `recs`, `applyLabel` and `accent` and loses `recommend` and `extra`; `Recommend` now exports `RecommendFeed`, `RecCard`, `FanCard` and `RecsControls` (`RecommendBlock`, `RecommendPanel` and `FanRow` retired); the popup card has one Recommendations row. Sync on the next `/sync-design`. BRAND.md's "never a second accent" is amended by this entry: moss is the state colour of the recommendations feed, ochre stays the brand.

### 2026-09-10 · The Fans like you reason on the supporters note, and the kit's calls while building 009
**Surface:** Host page (feed: the supporters note on a story, the recommendations block, the rail row and panel); popup; options page
**Was:** The supporters note read "30 supporters · +1 more you follow". The 009 planning entry below named the four kit pieces without their details.
**Is:** Under the Fans like you order the note gains a third span in ink 400: "· 3 fans who own 2 of yours". In the kit's `Recommend` pieces: Follow while busy is `aria-disabled` and `aria-busy` reading "Following…", never natively disabled, so focus survives the flip (the kit's rule since 005); the scored line is always drawn and the disclosure "How this is scored" holds the explanation, a null score reading "Not scored yet"; collapsed, the fan rows fill only what the strip leaves after the cards so the block never exceeds a header and one strip, and Show all counts releases plus fans; "early" also fires below 100 fans; play controls are named "Play"/"Pause" alone (no title in an attribute); Generate keeps the rail's micro-uppercase Rebuild idiom; the rail row's progress is determinate with a count when the pass reports one, else a full pulsing bar guarded by reduced motion; the card's art placeholder is the rule token. The popup gains two switch rows, a Forget row whose confirmation and result sit inline, and the rate-limit line with Dismiss; the options page gains a Recommendations section with the three Exploration levels as radio rows, each with its cost line.
**Why:** The build of 009, 2026-09-10; the reasons are the kit's own rules and the feature spec's ACs.
**Design system impact:** `FeedMarks.SupportersNote` gains `reason`; the `Recommend` pieces' props are the ones in `kit/Recommend/Recommend.d.ts`; `FilterRail` gains `recommend` (with `progress`) and `extra`; the popup and options cards gain the rows above. Sync on the next `/sync-design`.

### 2026-09-10 · Bandpass draws its own cards on the feed: the recommendations block, a rail row and a panel
**Surface:** Host page (feed); popup
**Was:** The 2026-09-08 rule that Bandpass never draws its own story card (it waited for the player); the rail's rows end at the job row and the filters.
**Is:** A block of our own in its own root above the story list, under the receipt: the mark, one ochre top edge (cards inside carry none), a two-line header (graph size and last extension; the held-out score in plain words with a disclosure), a strip of at most six compact release cards at a 200 px pitch with Show all, then fan rows, with Skip to the feed first. A static Recommendations row in the rail under the job row with one state line and Open; the job idiom only while collecting or generating. A panel anchored under that row that pushes the rail's rows down, never over the 975 px block or the player bar. Ochre never carries text under 19 px; counts in Inter with the locale's separator; mono for durations only. Two switches and a Forget row with an inline confirmation in the popup. On the options page, beside the shortcuts, a Recommendations section with one stepped control, Exploration (Light, Normal, Wide), each level with a one-line cost; the panel's header names the level in force.
**Why:** The player exists now, so a card of ours can play; the writes (wishlist, cart, fan follow) need the page's crumb; the person chose the feed page over a standalone page (009 planning, 2026-09-10).
**Design system impact:** Four new kit pieces to add on the next sync: `RecommendBlock`, `RecCard` (a compact variant of `WishlistExtras`), `FanRow`, `RecommendPanel`; `FilterRail` gains a row and an `extra` slot; the feed reference card gains the block above the list; the options page card gains the Recommendations section.

### 2026-09-10 · The fans you follow come first among a story's supporter thumbs, ringed
**Surface:** Host page (feed, the "supported by" block)
**Was:** Bandcamp's six thumbs in Bandcamp's order, newest buyer first; nothing said which of them you follow beyond the "+N more you follow" line.
**Is:** The thumbs of fans you follow move to the front of Bandcamp's row (their relative order kept) and each carries a 1 px ochre ring (`box-shadow`, no radius, on the thumb image itself). Thumbs Bandcamp appends on "more..." are arranged too. The nodes are Bandcamp's own, moved inside their container and styled inline, never removed; switch-off restores the order and the images. A thumb is matched to a fan through the page session's directory (slug to id, from the page data's initial thumbs and every buyer list this tab fetched), so a thumb the directory does not know stays where it was.
**Why:** The person, 2026-09-10: always put my followers at the beginning of the supporters list, with a thin border so they read as different.
**Design system impact:** none to the kit; the feed reference card should show one ringed thumb first in the row.

### 2026-09-10 · Six player and feed fixes from the person's pass
**Surface:** Host page (feed rail, the player bar on every page, discover); popup
**Was:** Rebuild ran its scan for about ten seconds with nothing taking the page (the receipt that used to say "Scanning" in the rail now sits above the feed, out of view when scrolled); a wishlist pressed on Bandcamp's own card left the bar's heart stale; a press on a card's play closed an open drawer (the outside-press rule from 005); a card press kept whatever another page had queued, so next played leftovers instead of the feed; a single track's album filled the drawer only on a press, so an open drawer showed the one track and the pill had no count; the popup said nothing about storage or the queue's size.
**Is:** The curtain goes up at the press, reading "Scanning · d of N days" (or "Waiting for Bandcamp"), then "Loading cards · n of N", then "Reordering". The bar's heart follows Bandcamp's own control on the playing card (the feed's `.collect-item`, the grids' actions block); on discover it reads the results' own flag, since the page's wishlist button sits in the column the layout hides. A play that follows an outside press within three seconds brings back the drawer that press closed; Escape and the pill stay the person's own closes. A card press starts with an empty queue. A single track's album is fetched the moment it starts, so the pill has its count and an open drawer fills. The popup gains a third line: "Storage · 1.2 MB · 84 tasks in the queue".
**Why:** The person's pass on v1.6, 2026-09-10.
**Design system impact:** none to the kit; the popup card gains the third line.

### 2026-09-09 · Discover extras follow a filter change's recolour
**Surface:** Host page (discover)
**Was:** The extras read the card's text colour once per card and kept it, so a filter switch that turned the page from white-on-black to black-on-white left Bandpass's text white on white.
**Is:** The colour is read on every paint, and the end of Bandcamp's colour transition (`transitionend` on the cards' text) repaints the mounted cards once, debounced. New cards mounted mid-transition are corrected by the same repaint.
**Why:** The person found it on 2026-09-09.
**Design system impact:** none.

### 2026-09-09 · A vertical volume column snapped to the bar's right
**Surface:** Host page (the player bar, every page); kit (`PlayerBar`, `Glyphs`)
**Was:** No volume control; the offscreen audio played at full level.
**Is:** A 44 px column to the right of the bar, separated by the ink hairline, the bar's host grown by that width to the right so nothing in the bar moves: the slider standing above (a 4 px track in the ink rule, ochre fill from the bottom, 6 px and ochre-light on hover or focus, a focus ring in ochre-light), the speaker button below it (44 px, `IconSpeaker`, a cross when muted, lit ochre-light at zero). Pointer, wheel, arrows and Home/End set it in 5 % steps; the speaker mutes and brings the last level back. The level is global to Bandpass: the worker keeps it in its own storage key, every open tab's bar follows, and it survives navigation and a restart. The drawers open above the bar at its full width, the column included.
**Why:** The person, 2026-09-09: a volume bar, vertical, its own column at the right, global across tabs.
**Design system impact:** `PlayerBar` gains `volume` and `onVolume` and the column; `Glyphs` gains `IconSpeaker`; the PlayerBar card and the overview frame should show the column and the wider bar (the bar is 44 px wider than 1.2 × the story column). None to the brand.

### 2026-09-09 · The Album pill stays on the feed, and a single track's shows its album; the pills abbreviate
**Surface:** Host page (the player bar on the feed); kit
**Was:** The Album pill appeared only when the current release had more than one track, so a track story (or a queued track) had no way into the album it came from. The pills read "Album · n" and "Queue · n".
**Is:** On the feed the pill is there whenever something plays. For a single track it reads "Albm" until the drawer is opened, which fetches the track's album once for the page session; then "Albm · n", and the drawer lists the album with the playing track lit, cart rows and Queue all reading the album. A press plays that track in the album and queues the rest, as an album card does. A standalone single reads "Albm · 1" and the drawer shows the one track. The pills read "Albm · n" and "Que · n"; the drawer region keeps the full words for its accessible name. The grids and discover keep no Album pill.
**Why:** The person (2026-09-09): keep the album button in the player all the time, and for a track show the album it is from; abbreviate to save space in the narrower bar. Built by a sub-agent in a worktree at the person's request; applied on main by the lead.
**Design system impact:** Mirror `PlayerBar.jsx` and `PlayerBar.d.ts` (`albumPill` prop, the abbreviated labels) with `/sync-design`; the PlayerBar card and the overview frame pick the labels up from the component. Add the two abbreviations to the copy conventions as the only ones the bar uses.

### 2026-09-09 · An options page for the keyboard shortcuts, and a link to it in the popup
**Surface:** Options page (new); popup
**Was:** No options page. The popup ended at the two status lines.
**Is:** `options.html`, opened in a tab: the mark and wordmark, "Keyboard shortcuts" at 20/500, one explanatory line, then a block on the ground with the ochre top edge holding the master switch, seven rows (action at 15/400, the key as a 44 px bordered mono button that reads "Press a key…" filled ochre-light while it listens, "Also bound to another action" under a clashing row), the digits row as a checkbox, and "Reset to defaults" as a 32 px bordered button. Rows are 44 px with the ochre hairline between them, the popup's switch row repeated. The popup gains one underlined text button, "Keyboard shortcuts", under its status lines.
**Why:** The person asked for shortcuts that they can change themselves; the popup is too small to hold seven bindings.
**Design system impact:** A new surface with no kit component yet: the options page is built from the popup's row and switch idiom and the kit's tokens. Add an `OptionsPage` frame to the design system if the surface grows; nothing to the brand.

### 2026-09-09 · The job row: a working glyph, two lines, a clear button; a Filters header
**Surface:** Host page (feed rail); kit (`FilterRail`)
**Was:** The job row under the header (earlier today) pulsed the Bandpass mark, put the label and the count on one line, and ran straight into the switches.
**Is:** The glyph is three 4 px ochre squares lighting in turn (the mark stays still; it names the product, it does not say "working"). Two lines: the glyph, the label at 500 and an X ("Clear the queue", a 44 px hit box around an 11 px glyph, muted until hover) on the first; the 2 px progress with its count in 11 px mono beside it on the second. Under the row a "Filters" section header in the rail's micro ochre, so the switches read as their own block and not as part of the job row. The X empties the waiting queue; a task in flight finishes; the hour's runs and any pause stay true.
**Why:** The person, 2026-09-09: a flashing logo does not read as working; the row needed separating from the filters; the count belongs with the bar, and the queue needs a way to be stopped from the rail.
**Design system impact:** `FilterRail`: the job row's two-line layout, the working glyph, `background.onClear`, the Filters header (card and overview frame). None to the brand.

### 2026-09-09 · The background job moves to the top of the rail and breathes; the receipt is a row above the story list
**Surface:** Host page (feed); kit (`FilterRail`, `FeedMarks`)
**Was:** "Fetching buyer lists and details · 12 of 80" sat above the rail's footer in muted text on the ground, easy to miss and, on a short viewport, below the fold of the rail's own scroll. The receipt ("Reordered by supporters · last 14 days · unheard only · 582 of 630 stories" with Bandcamp order) rode inside the rail as its first row, compact.
**Is:** The job is the row directly under the header (mark, wordmark, count): the passband fill, a mark that pulses in opacity at 1.4 s (Web Animations API from the component, no keyframes, still under reduced motion), the label at 500 in ink, the count in mono, the 2 px ochre progress on a white track. The receipt is a row above Bandcamp's "Fan Activity" heading at the story column's 645 px: a 1 px hairline border on the ground with the ochre left edge (tier 2), 12 px below it, the text at 13 px, Bandcamp order drawn as a 32 px bordered button; present only while something is reordered or filtered, so an untouched feed shows nothing. Rebuild's progress and Cancel use the same node. `FilterRail` loses its `receipt` slot; `FeedReceipt` gains `toast`.
**Why:** The person, 2026-09-09: the indicator must make it immediately clear Bandpass is still working, and the person must see at the top of the feed that the order is ours, with the way back one press away. This is also the kit's original placement for the receipt (1A: `FeedReceipt` above the story list); it moved into the rail in 003 to stick with the rail and now moves back.
**Design system impact:** `FilterRail`: remove `receipt`, move the background row under the header with the passband fill and the pulsing mark (update the card and the overview frame). `FeedMarks`: add `toast` to `FeedReceipt` and render the overview's receipt with it. None to the brand.

### 2026-09-09 · The rail's story filters join the switch block at the top
**Surface:** Host page (the feed rail); kit
**Was:** Two places did one job: Unheard only and New releases only were switch rows above Order, while Not in my collection, Purchasable and Albums only sat in an "Only show" section of checkbox options below Range, without counts. With no fan list loaded the scroll region ended mid-row, so "Not in my collection" showed cut off above the background line.
**Is:** All five are `Switch` rows in the one block above Order, in that order, each with the count of cards it alone would keep (the rail already showed that for Unheard only). The "Only show" section is gone. `rank()` returns the three counts; the controller passes them as `filters[].count`.
**Why:** The person (2026-09-09): two sections that do the same thing, live filtering, read as two kinds of control. One block, one format.
**Design system impact:** Mirror `FilterRail.jsx` and `FilterRail.d.ts` (`/sync-design`); update the FilterRail card and the overview frame, which still show the "Only show" section.

### 2026-09-09 · No em-dash anywhere public; the bar says "Nothing playing"
**Surface:** Host page (the player bar, the mini player, the wishlist card); kit
**Was:** The bar's second line joined artist and album with an em-dash; the bar and the mini player showed an em-dash as the title when nothing was loaded; the wishlist card showed one for an unknown track count.
**Is:** Artist and album join with the middle dot the kit already uses for counts ("Band · Album"). No track reads "Nothing playing", an empty state with words. An unknown count renders nothing. `tests/copy.test.ts` scans the kit, `src` and `entrypoints` for U+2014 outside comments, so none comes back.
**Why:** The person's rule (2026-09-09): never ship an em-dash publicly. It came up on the store name and applies to every string a person can read.
**Design system impact:** Mirror the three edits in `PlayerBar`, `MiniPlayer` and `WishlistExtras` (`/sync-design`); update their cards where they show the old strings. Add the rule to the copy conventions.

### 2026-09-09 · The manifest name is "Bandpass on Bandcamp"
**Surface:** Chrome (the store listing, `chrome://extensions`, the toolbar tooltip)
**Was:** `name` was `Bandpass`; the Chrome Web Store shows the manifest name as the listing title and the dashboard cannot override it, so the store would have shown the plain name.
**Is:** `name` is `Bandpass on Bandcamp` (the person's wording; an earlier draft the same day used an em-dash form, and the rule now is no em-dash in anything public) and `short_name` is `Bandpass`, so the store and the extensions page carry the descriptor and the places Chrome shortens still say Bandpass. The action's tooltip stays `Bandpass`.
**Why:** BRAND.md, Naming and legal: the listing title is the descriptor form, nominative fair use; the compound reads as endorsement. Publishing (`docs/store/`) made the manifest the only place to put it.
**Design system impact:** none.

### 2026-09-09 · 008: a block we draw whole on the following page, the host grid folded behind a control
**Surface:** Host page (the fan page's following tab, artists and labels); kit
**Was:** Bandcamp's following sub-tab is a grid of avatars with follow buttons and no release information. The kit has the rail (vertical), the wishlist extras (inside a host card) and the bar; nothing horizontal, no artist row, no card drawn by us end to end.
**Is:** Three new pieces: `FollowingControls` (the mark, range chips 3/7/14/30/60 days, a filled Look up carrying its size, the Unheard only switch with its count, the orders Newest release / Most releases / Supporters, Sort now, Cancel, and a full-width second line for the states so nothing reflows), `ArtistRow` (avatar, name link, location, "N new", a strip of as many release cards as fit with "+N more" expanding in place, a skip link, roving tabindex across the strip), and `ReleaseCard` (art with the supporters chip and the playing cover, title, artist when it differs from the row's band, the release date relative and in Inter muted, `WishlistExtras` with a new `stateLine` for "You own this" / "Pre-order" / "Not sold digitally" where a host row would have said it, a wishlist control). Type is Inter 400/500 at the host's sizes: the card is ours, not a treated host card, so the wishlist's Helvetica 700 titles are not copied. One ochre top edge on the whole block; rows separated by the ink hairline. While results are shown, Bandcamp's grid is hidden per element behind a persistent "Show the artists and labels grid" control at the head of the results (a named takeover: pushing the grid below tens of thousands of pixels of ours would have moved the host block in the way 1A forbids, and the follow buttons are the page's only function). Rows append in arrival order during a pass and sort at its end or on Sort now (003's rule: nothing moves under the reader). The range set differs from the rail's on purpose (a release horizon, not a feed window).
**Why:** The person's ask (2026-09-09): one place that says who they follow released something in the last N days, playable, buyable, wishlistable. The four reviews of the spec settled the containment, the type, the sort behaviour and the state lines.
**Design system impact:** Add `FollowingControls`, `ArtistRow` and `ReleaseCard` (component, `.d.ts`, card, an overview frame on the following page's geometry: block 1 234 px, cards at the wishlist's 230 px pitch, four per strip); add `stateLine` to `WishlistExtras`; document the "host grid folded behind a Show control" pattern as the third takeover tier after the treated card and the play takeover.

### 2026-09-09 · The toolbar row above the grids is gone
**Surface:** Host page (wishlist and collection grids); kit
**Was:** A row between the tabs and the grid: the mark, Play all / Pause all / Resume, "N items · N tracks known · playing track n of k · tracks loaded for k of N", and a live region for cart and loading announcements.
**Is:** No row. Play from the cards; the bar carries the transport and the counts nobody read are gone. `WishlistToolbar` is removed from the kit, the overview and the manifest; the wiring no longer announces cart adds or landings (the cart row's own status line and the card's loading note say what happened where it happened).
**Why:** The person, 2026-09-09: it provided no useful information or function.
**Design system impact:** Remove `WishlistToolbar` from the Claude Design project (component, card, overview frame); drop the zone B row from the wishlist overview.

### 2026-09-09 · Fixes from the first look at discover: the host's colours, a host above the overlay, a line for a stalled load, the row buy on track cards
**Surface:** Kit (`WishlistExtras`), host page (discover and the grids)
**Was:** The extras drew in the kit's ink on discover's dark, genre-coloured grounds and were barely visible. Bandcamp's "stretch link" anchor covers the whole discover card, so the wheel over a track list scrolled the page and a press could land on the link. A card whose release was queued behind a paused or spent scheduler said "Loading the rest of the tracks…" indefinitely. A single-track item had the cart row only.
**Is:** `WishlistExtras` takes a `palette` (ink, muted, rule and the two row tints) that the wiring derives from the card's own title colour; the tokens draw when none is given, so the wishlist is unchanged. The extras host is `position: relative; z-index: 2`, above the card's overlay. Under the loading line the card says why when the load is not next: "Paused · retrying in N min", "Done for this hour · tracks load later", "Loading · N ahead in the queue", from the scheduler's own state. A track card's row carries the buy as well as the cart row; the cart flow keys both on the same item, so one add shows on both.
**Why:** The person, 2026-09-09, on the first look at discover.
**Design system impact:** `WishlistExtras.d.ts` gains `palette`; the card should show a dark-ground variant. No token change.

### 2026-09-09 · The discover page takes the wishlist treatment, minus the toolbar and the chip
**Surface:** Host page (`/discover`)
**Was:** Bandcamp's discover: four columns of cards, a details column on the right for the selected item, a featured track behind the round play icon, no tracks, no buying in place.
**Is:** The details column and its divider are hidden and the grid takes the width; five columns whenever the grid is 1250 px or wider (Bandcamp's own count below). Each card keeps its art carousel, its round play icon and its genre pill, and gains the wishlist's extras block under the title: the artist, the track list at 130 px, per-track buys, the cart row at the minimum. The playing card shows the wishlist's cover with the pause glyph over the art. The bar is the wishlist's (feed width, centred on the grid, no Album pill). No toolbar row (the person: play from the cards) and no supporters chip (the page carries no count). Card data comes from the page's own results call, joined by item id; a card the results do not know stays Bandcamp's.
**Why:** The person, 2026-09-09: the details column is useless, the page has room for five columns, and the wishlist treatment is what they want here. No design round: every component is the wishlist's.
**Design system impact:** none to components or tokens; `kit/wishlist-overview.html` covers the card; a discover reference card can join the Reference group on the next push (the capture is `research/discover/`).

### 2026-09-09 · The playing card stays under "Unheard only"
**Surface:** Host page (feed)
**Was:** With "Unheard only" on, the card being played was marked seen after ten seconds and hidden at once, mid-track, under the person's pointer.
**Is:** The card in the Bandpass player is never hidden by "Unheard only" while it plays; it hides on the next recompute after the player moves on.
**Why:** The person, 2026-09-09.
**Design system impact:** none.

### 2026-09-09 · Design push: the wishlist reference card and doc
**Surface:** Claude Design project (Reference)
**Was:** The project had the feed's five Reference cards and `docs/FEED_REFERENCE.md`; the wishlist research reached it as two screenshots only.
**Is:** `reference/wishlist-anatomy.html` (the placement zones over the fold, self-contained) and `docs/WISHLIST_REFERENCE.md` (selectors, endpoints, paging, cart, buyability, the collection card) are in the project. The kit is not pushed from here by rule; the 2026-09-09 entries above are the designer's list of what the code changed (`note`, `resumable`, `expanded`, `inkScrim`, `paperFaint`, ink on ochre light, button-around-span cart row, no overscroll containment, `albumCount: 0` on the grids' bar).
**Why:** `/sync-design push` after v1.0.
**Design system impact:** none beyond the two files; the next pull brings back the kit as the designer reconciles it.

### 2026-09-09 · The card's track list no longer captures the wheel
**Surface:** Kit (`WishlistExtras`)
**Was:** The 130 px track list had `overscroll-behavior: contain`, which stops scroll chaining on every scroll container, overflowing or not: with the pointer over a one-track list the page would not scroll (the person).
**Is:** The containment is gone. The list scrolls inside when it overflows and hands the wheel to the page at its ends or when it has nothing to scroll.
**Why:** The person, 2026-09-09.
**Design system impact:** Update `WishlistExtras`'s card note on `listHeight`: the list scrolls inside and chains to the page at its ends.

### 2026-09-09 · No Album pill on the grids' bar; the bar's cart buys what plays
**Surface:** The bar (on the wishlist and collection grids)
**Was:** The bar carried both pills, Queue and Album, on every page.
**Is:** On the grids the bar has the Queue pill only; the album's tracks and their buys are on the card. The feed keeps the Album pill, its only place to see and buy tracks. The bar's cart button is what it was, now written down: it buys the current release, the whole album when an album plays (per-track buys live in the album view or on the card), the track when a track plays; its name says which ("Add <album> to cart · price" or "Add <track> to cart · price").
**Why:** The person, 2026-09-09: the album's content and functionality is elsewhere on that page.
**Design system impact:** Note the `albumCount: 0` variant of `PlayerBar` (no Album pill) in its card; no token or prop change.

### 2026-09-09 · The album buy is drawn small in a 44 px hit box; the per-track buy fills on hover; a grid card plays from track 1
**Surface:** Kit (`WishlistExtras`), host page (the grids)
**Was:** The cart row's button was a 44 px tall filled block, too large beside a 210 px card (the person). The per-track buy was flat text in the row's end slot with no hover fill, so it did not read as a button (the person). A card press on the grid started at the featured track.
**Is:** The cart row's `<button>` is a transparent 44 px hit box; the visible control is an inner `<span>` in `500 11px` with `3px 7px` padding, `ochreLight` (or the muted rule grey while unpriced), the inset ink edge on hover. The per-track buy takes an `ochreLight` fill on hover (flat once in the cart). A card press, the art, Play all and the run's own advance play a grid release from its first track; the queue holds the release's remaining tracks so Next walks the album and then the grid.
**Why:** The person's second look at the wishlist (2026-09-09); the 44 px rule kept by the hit box, not the drawn size.
**Design system impact:** Update `WishlistExtras`'s card: the cart row's button is button-around-span (the button transparent, the span the face); note the per-track buy's hover fill. No token change.

### 2026-09-09 · After usability run 1: the cover sits on the art, the chip says whether the list is open, a track card has one buy, the count is the grid's
**Surface:** Host page (wishlist and collection grids)
**Was:** The playing cover and the chip's host were absolutely positioned inside Bandcamp's art container, which is `position: static` on the live page, so the host sized to the card (228 × 522 px): a grey wash over the whole card, the pause glyph over the title, and every control on the playing card unreachable. The chip pressed Bandcamp's collectors link but told nothing about the list's state. A track card offered the same purchase twice (the row's buy and the cart row). The toolbar counted the cards in the DOM (a batch of 20) rather than the grid.
**Is:** The art container gets `position: relative` inline while treated (restored on switch-off), so the cover and the chip are the art's 210 × 210 px. The chip carries `aria-expanded` from Bandcamp's own `.deets` block. A track card's rows carry no buy; its cart row is the one purchase. The toolbar's "N items" is the page data's `item_count`; "tracks loaded for k of N" keeps counting what is on the page, and hides itself over 200 as designed.
**Why:** Usability run 1 (2026-09-09): the playing card was the one card the person could not click; the collection tab read "20 items" over 1 646.
**Design system impact:** none to tokens or components; `kit/wishlist-overview.html`'s playing frame already draws the cover on the art.

### 2026-09-09 · Kit review fixes: no native `disabled`, ink on ochre light everywhere, notes inside the list, a 44 px chip, "Resume"
**Surface:** Kit (`WishlistExtras`, `WishlistToolbar`, `FeedMarks`, `theme.js`)
**Was:** The cart row's button was natively `disabled` while unpriced or adding, so a keyboard press dropped focus to the body mid-flow (against the 005 C entry's own claim). Filled controls went from `ochreLight` to `ochre` under ink text on hover (3.8:1); the artist link and "view cart" were ochre text on the card (3.7:1); the track row's focus ring was `ochreLight` (2.2:1). The capped and failed notes were plain text nodes appended under the cart row, outside the fixed-height list. The cart error was concatenated into the button's name. The per-track buy's 150 ms dwell also swallowed a keyboard press. The buy slot was 30 px wide, narrower than "Adding…". The toolbar read "Play all" for a paused run from this grid, and "playing 2 of 9" read as items. `NowPlayingCover` carried `#fff` and a retyped ink `rgba`; `StoryBadge` a retyped paper `rgba`. The chip's button variant had a ~21 px hit area and no hover, focus or expanded state.
**Is:** The cart row's button is never natively `disabled`: the handler is gated and `aria-disabled` marks unpriced, adding and in-cart. Filled ochre controls keep the `ochreLight` fill in every state; hover is a 2 px inset ink edge. Links are ink text with an ochre underline. Focus rings are ink, on the row and on the buy. A `note` prop renders inside the 130 px list where the loading line lives. The cart error is a sibling `role="status"` line under the row; the button's name stays "Add to cart · $7". The dwell applies to pointer reveal only; focus and coarse pointers arm at once. The buy slot is 56 px. `WishlistToolbar` gains `resumable` ("Resume" with the play glyph), reads "playing track n of k", and drops `aria-pressed` (the changing name is the state). Two tokens: `BP.inkScrim` (ink at 55 %, the cover's wash) and `BP.paperFaint` (paper at 35 %, the chip's separator); the cover's button is `ochreLight` with an ink glyph. The chip's button variant sits in a transparent 44 px hit box with the chip drawn unchanged inside, an ink hairline on hover, an inset ink ring on focus, and `expanded` → `aria-expanded` when given. "View cart" is sentence case; the dead per-track `owned` state is gone; the `.d.ts` mount note describes what the port does.
**Why:** UX review (2026-09-09) findings 1, 5, 6, 8, 9, 13, 15, 16, 17, 18, 19 and the LOWs; WCAG 1.4.3 and 2.4.11 for the contrast and focus rings; the 005 C entry's own promise about focus.
**Design system impact:** In the Claude Design project: `WishlistExtras.d.ts` (`note`; `trackStates` without `owned`; the mount note), `WishlistToolbar.d.ts` (`resumable`; no `aria-pressed`), `FeedMarks.d.ts` (`expanded`), `styles.css` (`--bp-ink-scrim`, `--bp-paper-faint`), and a rule in `docs/IMPLEMENTATION.md`: filled ochre controls stay `ochreLight` + ink in every state with an inset ink edge on hover; links are ink with an ochre underline; focus rings are ink. Re-render the `WishlistExtras` and `StoryBadge` cards.

### 2026-09-09 · Review fixes on the grids: the host's artist line goes, the bar centres on the grid, the run ends with "End of the loaded list"
**Surface:** Host page (wishlist and collection grids), the bar
**Was:** A treated card showed the artist twice: Bandcamp's own "by <artist>" line (Helvetica 700, host grey) above ours ("by <artist> on <label>", Inter 400, ochre). The bar measured the feed's story column, which the fan page lacks, so it fell back to the feed's geometry and sat about 165 px left of the grid's centre. A run that ended on the grid said "End of the feed". The toolbar stayed mounted on the playlists and follow tabs, reading "0 items" with a dead Play all.
**Is:** `treatCard` hides the host's `.collection-item-artist` line inline (restored exactly on switch-off, with whatever inline value it had); the extras' artist line is the only one. The bar takes a `column()` from the page it is on: on the grids it is the grid's centre at the feed's 645 px column width, so the bar is the same 774 px as on the feed and centred on the cards. The worker picks the end note from the run's `expand` mark: "End of the loaded list" for a grid run, "End of the feed" otherwise. The toolbar mounts and unmounts with a treated grid.
**Why:** UX review (2026-09-09) findings 2, 3 and 4; the impl-spec's "nothing mounts on the other tabs' grids".
**Design system impact:** `kit/wishlist-overview.html` already omits the host artist line (its replica drew `.ttl` only), so none there; add `column` to `PlayerBar`'s mount note if the design system documents the bar's placement; none to tokens or components.

### 2026-09-09 · Kit adaptations for the wishlist grids: real track-row buttons, a persistent cart row, tokens (005 phase C)
**Surface:** Kit (`WishlistExtras`, `WishlistToolbar`, `FeedMarks`)
**Was:** `WishlistExtras` drew each track as a `div onClick` (not focusable, not named), showed its per-track buy only when hovered or settled, and rendered separate branches per release cart state including `owned`/`preorder`/`unpurchasable` text rows; `WishlistToolbar` carried disabled order chips and uppercase `micro` labels on "Play all"; `FeedMarks`' `StoryBadge` was always an inert `aria-hidden` div and `NowPlayingCover` shared the chip's `zIndex: 1`. Three literal hexes stood in for tokens: `#e6e0d4` (the rule), `#a4650f` (the toolbar's hover fill), `#fff` (buy-button text on an ochre fill).
**Is:** Every track row is a real `<button type="button">` named "<n>. <title>, <duration>", marks the playing row `aria-current`, shows an inset focus ring, and scrolls itself into view on focus. The per-track buy is in the DOM whenever the row can act, revealed on hover or focus-within (always on a `coarse` pointer), and ignores a click for its first 150 ms (a per-row dwell timer); once in the cart or owned, it stays in place reading "In cart"/"Owned" with `aria-disabled`, clicks doing nothing. The release cart row is present from the first paint as one element through idle → pending ("Adding…", `aria-busy`) → "In cart · <price>" (`aria-disabled`, never natively `disabled`, so focus is never dropped) with a "view cart" link to `bandcamp.com/cart` beside it; `owned`/`preorder`/`unpurchasable` render no row at all (Bandcamp's own actions row already says so, one line below). A new `cartError` prop shows its text in the price slot in place of the price. `WishlistToolbar` drops the order chips entirely (`orders`/`order`/`ordersEnabled`/`onOrder` gone from the component and its `.d.ts` — left out until ordering is built on this page, the person's call, 2026-09-09), gains a `playingOf` prop for "playing n of k", an empty state ("Nothing here yet", no Play all), and an always-mounted visually-hidden `liveRegion` slot; Play all is a real 44 px button with `aria-pressed`. Counts put every digit in a mono `<span>`; the words stay in the UI face, sentence case (no uppercase `micro` on "Play all" or the counts). `FeedMarks`' `StoryBadge` takes an `onClick`; given one it renders as a named `<button>` (`aria-label={label}`), not `aria-hidden`, with `pointerEvents: 'auto'` — the wishlist's supporters chip forwards its press to Bandcamp's own collectors link this way; without `onClick` the feed's chip is byte-for-byte what it was. `NowPlayingCover`'s `zIndex` moved to 0, one below the chip's 1, so a supporters chip on the same art always draws on top. `BP.rule` (`#e6e0d4`) replaces the repeated literal; the toolbar and per-track buy's ochre fill now reads `BP.ochreLight` with `BP.ink` text at rest and `BP.ochre` on hover, so no new `ochreDark` token was needed.
**Why:** AC-2, AC-9, AC-10, AC-11, AC-4, AC-8, AC-12 and AC-16 (005) all need the grid's controls to be real, named, keyboard-reachable buttons that never disappear mid-flow, and AC-16 requires tokens in place of the hexes that had crept into these two components plus the two 44 px hit areas (Play all, the cart row's button). Track rows themselves are the recorded exception: the list's 130 px height fits comfortably under two tracks at 44 px each, so rows are drawn at the list's own density — under 44 px — rather than forcing the list taller or showing fewer tracks per scroll; the 44 px minimum is met where the person actually presses (Play all, the cart row's button), not on every row.
**Flattened after the fact (same day):** the row is a `div` holding two sibling buttons, the play button and the buy, never one inside the other; focus anywhere in the row reveals the buy.
**Design system impact:** Update `WishlistExtras.d.ts` and `WishlistToolbar.d.ts` in the Claude Design project to match (`albumTitle`, `coarse`, `cartError`, `onViewCart` added; `orders`/`order`/`ordersEnabled`/`onOrder` removed); add `BP.rule` to `styles.css`'s token table; update `StoryBadge`'s and `NowPlayingCover`'s cards to show the button and hidden-chip variants side by side. `kit/wishlist-overview.html` should get a frame with an in-cart release and a "tracks loaded for k of N" toolbar to show the new states.

### 2026-09-09 · The popup's resume line names the wishlist too
**Surface:** Popup (MiniPlayer)
**Was:** "Open the feed to resume" when the run needs a page to fetch a stream from.
**Is:** "Open the feed or your wishlist to resume": the wishlist and collection grids answer the player's requests too (005).
**Why:** A run started on the wishlist would otherwise send the person to the feed for no reason.
**Design system impact:** Update the MiniPlayer card's needs-feed string.

### 2026-09-09 · Playing shows on the toolbar badge and in the tab title
**Surface:** Toolbar icon (extension action) and the feed page's `<title>`
**Was:** Nothing outside the bar said Bandpass was playing. Chrome's own playing icon never appears on the feed tab because the audio lives in the offscreen document, not in any tab, and Chrome has no API to mark a tab audible.
**Is:** While playing, the toolbar icon carries a badge with the play glyph "▶" (U+25B6) on the brand ochre `#BA7517` (`BP.ochre`), cleared on pause and stop; the feed page's title is prefixed "▶ " while playing and restored otherwise, never stacked, re-applied if Bandcamp renames the page.
**Why:** The person: a Bandcamp tab playing shows a playing icon in its name; playing from the feed did not. Two substitutes for the one signal Chrome cannot give us.
**Design system impact:** none to the kit. Noted for the brand: the badge is the one place the ochre carries a glyph on the browser chrome rather than marking a block; the glyph is the plain play triangle, not the Bandpass mark.

### 2026-09-09 · Pulled the wishlist design (treatment 2C); the shared kit files were not overwritten
**Surface:** Design system mirror
**Was:** The mirror held the feed kit as the code had grown it (follow, cart, queue sections, background row, 44 px rows); the Claude Design project held the wishlist design plus the *original* copies of the shared components, never reconciled with the code side's entries in this log.
**Is:** Pulled verbatim: `WishlistExtras`, `WishlistToolbar` (component, contract, card), `wishlist-data.js`, `wishlist-overview.html`, `wishlist-replica.css`, `explorations/wishlist-directions.html`, `wishlist-lab.css`, `readme.md`, `docs/IMPLEMENTATION.md`, `github.md`. Merged by hand: the `--wl-*` tokens into `styles.css` (keeping `--rail-w: 274px`, this log's 2026-09-08 entry), `SYMBOLS`/`fmtPrice` into `theme.js` (the extension's `money` and `formatMoney` now print the same way: "$9", "€1.50", "free"), `NowPlayingCover` into `FeedMarks` as a real button. Not pulled: the design side's `PlayerBar`, `AlbumDrawer`, `QueueDrawer`, `FilterRail`, `Glyphs`, `FeedMarks` bodies, which would have reverted every code-side change since 003. `_ds_manifest.json` patched for the new components, cards and tokens.
**Why:** The design side had not folded the code side's kit changes in, so a verbatim pull of the shared files would have broken the shipped feed. The wishlist pieces are new and came in whole.
**Design system impact:** The design project needs the reconciled kit pushed or re-authored from this mirror before the next pull can be verbatim; until then every pull of a shared component is a merge. The order chips in `WishlistToolbar` are left out by the extension for now (the person, 2026-09-09) and the per-track buy hides when the release is in the cart (open decision 5, decided); Bandcamp's "appears in N collections" line is hidden under our cards (open decision 6, decided: chip on the art only).

### 2026-09-08 · The cart and follow are icons on the bar; a cart button per album track
**Surface:** Host page (PlayerBar, AlbumDrawer, Glyphs)
**Was:** Follow was a text pill; there was no way to buy from the player; the drawer had "Wishlist album".
**Is:** Two new glyphs: `IconCart`, a dollar sign in a ring (filled when in the cart), and `IconFollow`, a person and a plus (filled when following). Both are 44 px icon buttons on the bar between the heart and the open link, named in full ("Add <release> to cart · €9.00", "Follow <artist>") with pressed state. Each priced track row in the album drawer ends in the same 44 px cart button. "Wishlist album" is gone from the drawer: the heart on the bar is the one wishlist control.
**Why:** The person: buttons as icons with dollar signs rather than text, a purchase per track and per release, and the drawer's wishlist duplicated the bar. The add is Bandcamp's own cart call at the minimum price, observed live.
**Design system impact:** Add the two glyphs to the Glyphs card; `PlayerBar` gains `cartLabel`, `inCart`, `cartPending`, `onCart` and its follow is an icon; `AlbumDrawer` gains `currency`, `inCartIds`, `cartPendingId`, `onCartTrack` and hides Wishlist album without a handler; `theme.money`. The ochre-marks-ours rule holds: the ring fills ochre-light only when the item is in the cart.

### 2026-09-08 · The queue list is the whole picture, and one track per card
**Surface:** Host page (QueueDrawer, PlayerBar)
**Was:** The Queue pill appeared only with an explicit queue and listed only that; an album card played through its release.
**Is:** The pill is always there ("Queue", or "Queue · N" for what comes next). The list shows the last five played as muted plain rows, the current row filled with the passband and scrolled to the middle, then queued tracks (play, remove), then the run's next cards (play jumps there, Skip drops it). Clear empties both. An album card plays its featured track only; "Queue all" is how the rest of a release gets heard.
**Why:** The person wanted to see where they are in the run, previous and next, and to prune it; and did not want albums to take over the run.
**Design system impact:** `QueueDrawer` gains `history`, `current`, `upcoming`, `onPlayUpcoming`, `onSkipUpcoming`; rows for played and current are not buttons. Update the QueueDrawer card with the three sections.

### 2026-09-08 · Two switches on the rail's top row: Unheard only, New releases only
**Surface:** Host page (FilterRail)
**Was:** One switch, "New only", across the full row.
**Is:** Two switches, one per row, each with its count: "Unheard only" (the old New only, renamed because "new" now means something else on this rail) and "New releases only", which keeps the release stories and hides the purchases. Same checkbox vocabulary, ochre left edge and passband fill when on. (First cut had them side by side; the person: the labels got cut, so they are stacked.)
**Why:** The person: the feed has two kinds of cards, what fans bought and what labels released, and wanted to keep only the releases. Off by default.
**Design system impact:** `FilterRail` gains `releasesOnly`, `releasesCount`, `onReleasesOnly`; rename the New only label on the card; show the row with both switches.

### 2026-09-08 · A fourth order: Release date
**Surface:** Host page (FilterRail, FeedReceipt)
**Was:** Three orders: Newest first, Bought by fans you follow, Supporters.
**Is:** "Release date" as the fourth radio; the receipt reads "Reordered by release date" and, as dates arrive, "Re-rank (N of M dates known)" the way the followed-fans order does for lists.
**Why:** The person asked to sort by when the music came out rather than when someone bought it. The date comes from the release call the track-count chip already makes, so nothing new is fetched for albums; tracks ask once.
**Design system impact:** Add the fourth order to the FilterRail card's demo data; nothing else.

### 2026-09-08 · The bar stands under the cards, not across the page
**Surface:** Host page (PlayerBar, QueueDrawer, AlbumDrawer)
**Was:** The bar spanned the viewport, with the transport at the left and the heart, follow, open and drawer pills pushed to the far right; the scrubber ran the whole width; the drawers listed tracks in two columns 240–260 px tall.
**Is:** The bar's host is 1.2 × the story column's measured width (774 px on the 645 px column), centred on the column, clamped to the viewport, re-measured on resize; the kit draws inside it with `fixed` off and a flexible title block instead of a fixed 232 px. The drawers list tracks in one column, eight rows (352 px) before they scroll.
**Why:** The person: at full width the scrub was too long and the two button groups too far apart to use quickly with a mouse; a bar the width of the cards plus a little reads as belonging to them. One column fits the narrower bar and keeps the row order readable.
**Design system impact:** `PlayerBar`'s title block flexes (`flex: 1 1 120px`); `AlbumDrawer` and `QueueDrawer` gain `maxHeight`; the overview should show the bar at 774 px under the column rather than full width. The rail's clearance from the bar is kept (at 1539 px the two overlap by about 65 px).

### 2026-09-08 · The background queue shows in the rail as one job
**Surface:** Host page (FilterRail)
**Was:** The queue's state lived in the popup's one line ("Background · 37 waiting"); on the feed nothing said how much was left after a Rebuild.
**Is:** A row above the footer: "Fetching buyer lists · 83 of 120" in the muted 12 px face with the count in the mono face, and a 2 px ochre progress on the soft passband track under it; "Paused · retrying in 5 min" and "Done for this hour · 9 waiting" for the other states; nothing when idle or background is off. `role="progressbar"` with the values, no live region (it changes every two seconds).
**Why:** The person watched a 7d Rebuild finish and had no way to tell how long the buyer lists would keep arriving; the rail is where the Rebuild lives, so its aftermath belongs there too.
**Design system impact:** `FilterRail` gains `background`; add the row to the FilterRail card. The 2 px progress is the one place a bar of ochre appears on the rail; it is progress, not an accent.

### 2026-09-08 · A 216 px rail between 1423 and 1539 px
**Surface:** Host page (FilterRail)
**Was:** The 274 px rail needs a 1539 px viewport; below that nothing of the rail mounted (the "narrower floor later" the person asked for).
**Is:** Between 1423 and 1539 px the rail mounts at the kit's original 216 px (`width` prop; the host's width follows), switching live with the viewport. Below 1423 px still nothing; the collapsed one-button form stays with the designer.
**Why:** 216 is the width every rail row was laid out at before the person asked for more room, so it needs no new layout; the fan rows truncate names a little earlier and the receipt wraps one line more.
**Design system impact:** none to tokens (`--rail-w` stays 274 as the preferred width); note the two widths on the FilterRail card.

### 2026-09-08 · The sidebar's tiles play through Bandpass and carry the playing cover
**Surface:** Host page (feed sidebar, "New releases from artists you follow")
**Was:** The takeover named one control, the story art; the tiles' play and Preview went to Bandcamp's player and its embedded iframe.
**Is:** Both go to Bandpass. A playing tile's 135 px art gets the same `NowPlaying` chip and `PlayCover` over Bandcamp's 36 px play control as a story's 300 px art. Preview opens the album drawer instead of the iframe. No Queue control on a tile: the actions row is 135 px wide and already holds buy now, wishlist and hear more.
**Why:** The person asked for every way to start music on the feed to use one player; two players on one page was the thing 004 set out to end.
**Design system impact:** none to the kit; the feed reference should show the tile with the cover once, at 135 px, to check the chip does not crowd the art.

### 2026-09-08 · Follow lives on the bar as a pressed pill, and in the album drawer
**Surface:** Host page (PlayerBar, AlbumDrawer)
**Was:** No follow control anywhere in Bandpass; the design system's bar had the heart, the open link and the two drawer pills.
**Is:** A text pill between the heart and the open link, "Follow" at rest (hairline, ochre text) and "Following" when pressed (ochre fill, ink text), `aria-pressed`, named "Follow <artist>", 44 px tall; the same as a button in the album drawer's row before "Wishlist album".
**Why:** The person asked for a follow toggle; the artist is what the bar is already about, and the pill vocabulary (hairline at rest, filled when on) is the one the drawers' pills use, so the state reads without a new glyph.
**Design system impact:** `PlayerBar` gains `following`, `followPending`, `onFollow`; `AlbumDrawer` gains the same; the `Pill` takes `pressed`, `label`, `pending`. Update both cards.

### 2026-09-08 · Direction 1A: Bandpass stays in the margins
**Surface:** Host page (feed)
**Was:** Three candidates in the design system's `explorations/feed-directions.html`: 1A margins, 1B toolbar over the feed with the player docked in the sidebar, 1C a Bandpass route beside the feed.
**Is:** 1A. `FilterRail` fixed in the left gutter, `PlayerBar` fixed at the bottom with `QueueDrawer` and `AlbumDrawer` opening upward, `FeedReceipt` above the story list, `StoryBadge` and `TrackCount` on the art. The scrubber was promoted to a full-width row of its own. Bandcamp's 975 px block never moves.
**Why:** Cheapest to build, nothing of Bandcamp's is pushed below the fold, and the off switch is honest. Costs 104 px of feed to the bar and hides the rail under about 1250 px.
**Design system impact:** none; this is the design system's own decision, recorded here so the code side has it. Open questions it leaves for engineering are in `docs/tech/decisions.md` (playback continuity across navigation, the seen rule).

### 2026-09-08 · Mark all as seen joins the rail footer
**Surface:** Host page (FilterRail)
**Was:** Footer holds Reset and the count / Rebuild button; no way to clear the New only baseline.
**Is:** A "Mark all as seen" action beside Reset. It marks every loaded story as seen and shows a short undo. Seen is defined as played for at least 10 seconds, so this is the only bulk path into the seen store.
**Why:** New only degrades without a reset; the rail footer is where the person already looks for Reset.
**Design system impact:** Add the action to `FilterRail` (a prop such as `onMarkAllSeen`, and the undo affordance) and to `kit/FilterRail/card.html`; note the 10-second seen rule in `docs/IMPLEMENTATION.md`.

### 2026-09-08 · A presence badge stands in for the rail until 003
**Surface:** Host page (feed, left gutter)
**Was:** Nothing of Bandpass on the page before the rail ships.
**Is:** The rail's header alone, at the rail's exact geometry (fixed, left 8 px, top aligned to `#dash-container`, 216 px, hidden under 1250 px): mark, wordmark, and a live "N stories" count set in ink for contrast. Not interactive.
**Why:** The scaffold needs one visible, testable thing built from the real kit so design and code can be iterated on the live page. Drawing it as the rail header means the rail grows in place later rather than moving.
**Design system impact:** none to the kit. Note in `docs/IMPLEMENTATION.md` that the count in the rail header should be ink, not ochre, at 12 px on the warm ground (3.6:1 as drawn); the scaffold sets it in ink.

### 2026-09-08 · The rail needs 1423 px, not 1250
**Surface:** Host page (FilterRail, presence badge)
**Was:** `docs/IMPLEMENTATION.md` says the rail hides itself below about 1250 px because there is no gutter.
**Is:** The gutter beside the centered 975 px block is (viewport − 975) / 2, so a 216 px rail at 8 px from the edge needs 975 + 2 × 224 = 1423 px. At 1250 the gutter is 137 px and the rail would cover the first story's avatar and follow control. The scaffold mounts the badge at 1423 px and above and not at all below.
**Why:** Arithmetic. The collapsed one-button form the handoff mentions is what belongs between 1250 and 1423.
**Design system impact:** Correct the number in `docs/IMPLEMENTATION.md` and design the collapsed rail button for viewports under 1423 px. Also: the kit's `theme.js` exports only `micro` and `numeric`; `body` and `small` would let the popup consume them rather than retype `--bp-body` and `--bp-small`.

### 2026-09-08 · TrackCount on track stories is an open design question
**Surface:** Host page (feed, FeedMarks)
**Was:** `TrackCount` renders only for `itemType: 'album'`.
**Is:** Unchanged in 002. Nine of the ten stories on the captured feed are tracks, most from an album whose id the entry carries, so the count is one release fetch away; the chip could read "9 tracks" or "1 of 9" there.
**Why:** The kit is explicit, so code follows it until the designer says otherwise.
**Design system impact:** A decision on `TrackCount` for track stories from an album, and its wording; the release-details endpoint makes either cheap.

### 2026-09-08 · Feed marks mount on the story's art container, not `.collection-item-art`
**Surface:** Host page (FeedMarks)
**Was:** `docs/IMPLEMENTATION.md` mounts `StoryBadge` and `TrackCount` on `.collection-item-art`.
**Is:** On the captured feed that class is the sidebar's new-release `<img>`; a story's art is `div.tralbum-art-container.track_play_auxiliary`, which is also Bandcamp's play trigger. 002 mounts there, in a shadow host with `pointer-events: none` and `aria-hidden`, and renders no chip for releases under two tracks (the kit's `!count` guard lets "1 tracks" through).
**Why:** The named target does not exist on stories, and a chip that eats a play click breaks the page (BP-1).
**Design system impact:** Correct the mount target in `docs/IMPLEMENTATION.md`; in `kit/FeedMarks/FeedMarks.jsx` change the guard to `count < 2`, add `pointerEvents: 'none'` when `onClick` is absent, `aria-hidden` on both chips, and make the clickable variant a `<button>` before 004 uses it. Lay out `TrackCount` and `StoryBadge` as one group across the top edge in 003, not two independent corners.

### 2026-09-08 · Range chips change, and the walk needs a progress row
**Surface:** Host page (FilterRail, feed)
**Was:** Ranges 24h, 7d, 30d, All; the footer button reads "Rebuild feed" or "N of M"; no progress state.
**Is:** Ranges 24h, 3d, 7d, 14d, 30d; no All. Rebuild walks the whole range, which can take minutes, so a tier-2 progress row appears above the list while it runs: "Scanning · 3 of 7 days", with a thin ochre bar, and the receipt replaces it when done. The footer button reads "Scanning…" meanwhile.
**Why:** The person wants full ranges rather than a cap, and a wait that long has to be legible on the page, not only in the popup.
**Design system impact:** Add the progress row to FeedMarks (or a `progress` state to FeedReceipt), and note the new range set in `docs/IMPLEMENTATION.md` and the FilterRail card. Also noted: Bandcamp's own template shows a buyer's comment twice on album stories (`why-text` under the headline and again beside the avatar); left as is, for the designer to decide whether Bandpass should tidy it.

### 2026-09-08 · StoryBadge counts are exact
**Surface:** Host page (FeedMarks)
**Was:** `following` was to come from the six supporter thumbs the feed shows.
**Is:** From the full supporter list fetched per item in the background, tracks combined with their album. Until fetched, the badge shows the total only.
**Why:** The person wants exact counts and the buyer lists kept.
**Design system impact:** none to the kit; the "you follow" number may arrive a few seconds after the total, so the chip grows once. Worth a glance at the transition.

### 2026-09-08 · The rail's controls become real buttons
**Surface:** Host page (FilterRail)
**Was:** Options, filters, fans and New only are `div role="button"` with `onClick` only; the solo control appears on hover.
**Is:** Each control is a `<button>`; orders carry `aria-pressed`, filters, fans and New only `role="checkbox"` with `aria-checked`; Enter and Space work because the element is a button; solo is always rendered; the rail host is first in tab order and holds a polite live region.
**Why:** A keyboard or touch user could not operate the rail at all (UX review, 003).
**Design system impact:** Change the elements in `kit/FilterRail/FilterRail.jsx`; no visual change except the solo control's permanent presence at reduced weight.

### 2026-09-08 · FilterRail learns Rebuild's states and Mark all as seen
**Surface:** Host page (FilterRail)
**Was:** Footer label hardcoded to `dirty ? 'Rebuild feed' : 'N of M'`; no prop for Mark all as seen, undo, scanning or cancel.
**Is:** New props `onMarkAllSeen`, `undo { label, onUndo }`, `scanning { label, done, of }`, `onCancel`. While scanning the footer button reads "Cancel scan". Mark all as seen sits on its own row above the footer rule; the undo replaces it until the next rail action. Only Order and Range set `dirty`; filters, fans and New only apply live.
**Why:** The footer's 194 px cannot hold three labels; "Scanning…" did not read as a cancel; two rules ("nothing until Rebuild" and "filters apply live") collided.
**Design system impact:** Add the props to `FilterRail.d.ts` and the states to `card.html`; document the dirty rule in `docs/IMPLEMENTATION.md`.

### 2026-09-08 · The receipt and the progress row are one node
**Surface:** Host page (FeedReceipt)
**Was:** A progress row above the list during the walk and a receipt after it, two nodes in one slot.
**Is:** `FeedReceipt` gains `progress { label, done, of }`, `filtersLabel`, `note`, and a "Re-rank" action; it reads "Filtered" when no order is applied. One tier-2 treatment throughout, so nothing jumps when scanning ends.
**Why:** Two banners swapping in the same slot moved the list and read as two things.
**Design system impact:** Extend `FeedMarks.jsx` and its `.d.ts`; the walk's two phases ("Scanning · N of M days", "Loading cards · N of M") are both `progress`.

### 2026-09-08 · Both chips share one host along the art's top edge
**Surface:** Host page (StoryBadge, TrackCount)
**Was:** Each chip pins its own corner with `position: absolute`; 002 mounted a full-art host for one chip.
**Is:** One shadow host per art with a flex row; the chips accept `inline: true` and lay out statically, TrackCount left, StoryBadge right. Ink text on an ochre-light fill and ink for ochre-on-paper labels where the 4.5:1 line was missed (measured: ink or white on ochre is 3.7:1; ink on ochre light is 6.4:1, so the filled control uses `ochreLight`; ochre keeps the edges, rules and the mark).
**Why:** Two hosts could not guarantee "never overlapping"; the contrast finding from 001 applied to the rail's Rebuild button and the receipt's action too.
**Design system impact:** `inline` prop on both chips, `white-space: nowrap` and `flex-shrink: 0` on the chip so a row of two never wraps (seen live 2026-09-08 on a 300 px art with both chips); colour swap on the Rebuild button, "None/All", "only" and "Bandcamp order". Mono digits for feed counts are accepted as a brand exception (audio data plus counts), noted in `BRAND.md` on the next sync.

### 2026-09-08 · The collapsed rail under 1423 px is not built in 003
**Surface:** Host page (FilterRail)
**Was:** The 1423 px entry called for a collapsed ochre button between 1250 and 1423 px.
**Is:** Below 1423 px nothing of the rail mounts. The page always loads in Bandcamp's order and live filters need no rail to be undone on reload, so the narrow case is not a trap. A collapse control on the rail itself is also deferred; the popup switch is the off control.
**Why:** Scope; the person iterates at 1440 px and wider.
**Design system impact:** none yet; the collapsed state stays drawn and waits for a spec.

### 2026-09-08 · The receipt moves into the rail, and the rail is 238 px
**Surface:** Host page (FilterRail, FeedReceipt)
**Was:** `FeedReceipt` above the story list, 595 px wide; rail 216 px.
**Is:** The receipt is the rail's first row (`receipt` prop, `compact` layout: text above, actions below), so it stays in view while the list scrolls. The rail is 238 px wide (10 % more) to give it room; the breakpoint follows (975 + 2 × (8 + 238) = 1467 px). The count reads "30 stories" when nothing is filtered out, "4 of 10 stories" when filters hide some, and cards older than the range are counted apart as "80 older hidden" rather than folded into the total.
**Why:** First live use: the receipt scrolled away as soon as the person read it, and "30 of 110" read as a bug when 80 of the 110 were simply older than the 24-hour range.
**Design system impact:** `--rail-w` 238 in `styles.css`; `receipt` prop on `FilterRail`, `compact` and `olderHidden` on `FeedReceipt`; the mount table in `docs/IMPLEMENTATION.md`; `kit/overview.html` still shows the receipt above the list and needs redrawing on the next sync.

### 2026-09-08 · The rail's footer always reads "Rebuild feed"
**Surface:** Host page (FilterRail)
**Was:** The footer button read "110 of 110" as a count until order or range changed, then "Rebuild feed".
**Is:** It always reads "Rebuild feed" (filled ochre light when order or range changed, outlined otherwise; "Cancel scan" while scanning). Counts live in the receipt.
**Why:** The person asked what "110 of 110" was for; a count that is also the primary action is two things in one control.
**Design system impact:** `FilterRail.jsx` footer; `dirty` now only changes the fill. Times bought also breaks ties by supporter count (`docs/specs/003-rail-and-marks/feature-spec.md` AC-9), because in a short range almost every item is bought once and the order looked random.

### 2026-09-08 · The badge counts the others, the orders shrink, the rail is 274 px
**Surface:** Host page (StoryBadge, FilterRail)
**Was:** `StoryBadge` read "48 supporters · 1 you follow"; Order offered Newest first, Fans you follow, Times bought, Supporters, Price; rail 238 px.
**Is:** Every story is in the feed because someone you follow bought it, so one is the floor: the badge now reads "+2 others you follow" and says nothing about following when the story's buyer is the only one. Order is Newest first, Bought by fans you follow, Supporters: Times bought duplicated Supporters in practice and Price was noise. The rail is 274 px (15 % more) and needs a 1539 px viewport.
**Why:** The person's read of the first live feed.
**Design system impact:** `StoryBadge` `following` semantics and default label in `FeedMarks.jsx`/`.d.ts`; `--rail-w` 274; demo orders in `kit/demo-data.js` and `card.html` still list the old five and want trimming on the next sync; the breakpoint note in `docs/IMPLEMENTATION.md`.

### 2026-09-08 · A curtain over the page while Bandcamp loads the cards
**Surface:** Host page (new, `src/rail/curtain.ts`)
**Was:** During Rebuild's load phase the page scrolled itself to the bottom repeatedly in full view.
**Is:** A paper curtain (fixed, full page, under the rail) with the mark, "Loading cards · N of M", one line saying the page is scrolling on its own, and Cancel. It drops after the reorder, and the page returns to the top. The rail's receipt row shows the same progress throughout.
**Why:** The person: the jitter is expected but not worth watching; show that Bandpass is building and hide the jumping.
**Design system impact:** A new tier-1 piece not yet in the kit: add a `Curtain` component (paper at 0.96, ground panel with the ochre top edge) on the next sync; tokens only in the code today.

### 2026-09-08 · The followed count moves under "supported by"; avatars in Who bought
**Surface:** Host page (FeedMarks, FilterRail)
**Was:** "+N others you follow" on the art chip; hatched squares beside the fans in the rail.
**Is:** A `FollowedNote` line under Bandcamp's own "supported by" block: the mark and "+1 more you follow" in ink, nothing at one. The art chip keeps track count and supporters only. The rail's fan rows show the fan's avatar (Bandcamp's own 50 px thumb, drawn at 18 px) as an `<img>` element with an empty alt; the adapter accepts only `https://f4.bcbits.com/img/...`, so nothing else can reach the row, and nothing is stored.
**Why:** The person: the followed count belongs with the supporters it describes, and faces make the buyer list scannable.
**Design system impact:** New `FollowedNote` in `kit/FeedMarks`; `StoryBadge`'s default label is "more you follow" and Bandpass no longer passes it `following`; `FanRow` renders `avatarUrl` as an `<img>` (the CSS `url()` interpolation is gone). `card.html` for FeedMarks wants the note drawn beside the art on the next sync.

### 2026-09-08 · The player kit grows the states 004 needs
**Surface:** Host page (PlayerBar, Scrubber, QueueDrawer, AlbumDrawer, FeedMarks), Popup (MiniPlayer)
**Was:** `PlayerBar` with 28 and 34 px icon buttons, art as a CSS `url()`, no loading, restored, note or pending state; drawer rows as `div onClick` / double-click with a hover-only remove; `Scrubber` with `outline: none`; no popup piece; no per-card queue control; no now-playing mark.
**Is:** Every control a named `<button>` in a 44 px hit box (the glyph stays its size); art everywhere as an `<img>` built from an art id; `PlayerBar` gains `busy` ("Loading…"), `restored` ("Paused where you left it"), `note` ("End of the feed", a skipped track), `nextDisabled`, `wishlistPending`, `announce` (a polite live region), and the drawer renders in a focusable `#bp-drawer` region that the pills point at with `aria-expanded`/`aria-controls`; the play square is ochre light with ink, like every filled control since the contrast finding; `Scrubber` shows focus with an inset ring; queue rows are a play button and an always-present remove button; album rows are buttons with `aria-current`; new `NowPlaying` chip (ochre light, "playing"/"paused") in the art row; new `QueueButton` (mark + "Queue", ink, underline on hover) for the card's actions row; new `MiniPlayer` for the popup (art, title, artist, one control; "Open the feed to resume" when a stream needs the feed).
**Why:** The 004 UX review: keyboard reach, the 44 px rule, states the spec needs, and a popup piece the kit lacked.
**Design system impact:** All of the above in the kit mirror; `card.html` for PlayerBar, QueueDrawer, AlbumDrawer and the new MiniPlayer card want redrawing on the next sync; `docs/IMPLEMENTATION.md` mount table gains the MiniPlayer and the spacer.

### 2026-09-08 · Queue control at rest, three chips, and the drawer's focus
**Surface:** Host page (FeedMarks, PlayerBar)
**Was:** `QueueButton` in ink with an underline only on hover, `disabled` once queued; the art row could carry three chips; the drawer focused its first button (Clear), and closing returned focus to the first pill whichever had opened it.
**Is:** `QueueButton` is ochre with a resting underline (it sits beside Bandcamp's blue links and has to read as ours and as a control), stays focusable when queued (`aria-disabled`), and keeps a 24 px height as the one exception to the 44 px rule, since it lives in Bandcamp's own 14 px actions row. While a card plays, the art row shows "playing" and the supporters, not the track count (the drawer has it). The drawer region takes focus itself, and Escape or the pill returns focus to the pill that opened it. The now-playing chip's mono lowercase wording follows the other chips on the art.
**Why:** The 004 UX review on the built code.
**Design system impact:** `QueueButton` colours and `aria-disabled` in `FeedMarks.jsx`; the 24 px exception recorded here; the album drawer receives `label` and `year`.
