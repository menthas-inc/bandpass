# 039 Bandpass for Mac, feature spec

Status: reviewed 2026-12-17 (project lead, UX, host page, security). From the prototype the person approved ("otherwise looks good, continue"), with downloads added the same night at their word. What the reviews asked for and did not get,
and the gate, are at the end. The number in brackets after a heading is the slice it is built in (Slices).

## Why

The person, 2026-12-16: "let's start building a desktop app for mac. native." The phone apps are for listening and quick digging. The desk is where the person works through a wishlist and buys, digs in several
directions at once, and browses what they own. A wide window should be used as one, and their own music should play through their own account without running into a limit.

## The contract

- **The prototype** (`design/mac/prototype/`) decides layout, words and what a control does. What it makes up (its notes list it) is no promise.
- **The phones** decide everything the prototype does not show: the rules, words, states and failures of `035-ios-app/parity-screens.md` and `parity-behaviour.md` hold on the Mac, except where **Differences** below says otherwise.
- Words in the interface name things. They do not explain the interface (the person, 2026-12-16).

## Words

- **Tab**: a place to dig, with its own history, filters and **queue**: the list it last played and the place in it.
- **The playing tab**: the tab whose queue sounds, or would on Play.
- **Purchase**: one thing owned, an album or a track, as Bandcamp sold it.

## Rules

### The window and its tabs (2)

- AC-1 The window has the sidebar, the tabs, the page, the player at the bottom, and a side panel that opens on Playing, Queue, Cart or Downloads. From 940 points wide up nothing overlaps or is cut off sideways.
- AC-2 ⌘-click or a middle click on anything that leads somewhere opens it in a new tab behind the one in front, which stays as it is; ⌘⇧-click goes to it. ⌘T, ⌘W, ⌘1 to ⌘9, ⌘[ and ⌘] do what they do in a browser.
- AC-3 A tab keeps its own back and forward, and on each page its scroll, order, filters and search text while the tab lives.
- AC-4 Play in a tab makes that tab the playing one. The tab that played before keeps its queue and its place to the second; playing it again from its tab or from the Queue panel goes on from there. Next, previous and
  the end of a track stay in the playing tab's queue.
- AC-5 At the end of the queue the music stops. Nothing is added by itself and no other tab takes over.
- AC-6 Every tab with a queue says on its tab whether it is playing or paused, and pauses or plays from there. The player says which list the music comes from and leads to that tab.
- AC-7 Closing the playing tab does not stop the music; its queue goes once something else plays. The last tab cannot be closed.
- AC-8 Quitting and opening again brings back the tabs, their places and their queues, paused. Only the tab in front reads its page; another does when it is opened.
- AC-8a Closing the window leaves the app and its music running; the Dock icon brings the window back as it was. ⌘Q quits, asking first only while files are downloading. The window has a least size and fills a screen.
- AC-8b The menu bar has the system's Bandpass (Settings ⌘,), File, Edit, View, Window and Help menus, and a Controls menu for the player. Copy, paste, select all and undo work in every field.

### Playing (2)

- AC-9 Music the person owns plays in the better stream Bandcamp gives its owner (MP3 V0 today) and everything else in the ordinary one. If the better one cannot be had, the ordinary one plays, with no message.
- AC-10 Bandpass sets no limit on how often anything is played (038's AC-11 loses its count in the same change). A track Bandcamp refuses is a track that does not load: one more try, then the next, and a stop after three in a row.
- AC-11 A play on the Mac is written as one on a phone is: the heard mark at three seconds, the play with its list, sent as the phones' apps send it.
- AC-12 The Mac's media keys, Control Center and headphones act on the playing tab, and show the track. Sleep pauses; waking does not play.
- AC-13 Remote control (038) works with the Mac as player and as remote, as 038 says for a device. Its queue is the playing tab's.
  While the Mac is a remote no tab is the playing one, every tab keeps its queue, and the Queue panel shows the player's. Switch here gives the music to the tab in front.

### Lists (2, picking in 3)

- AC-14 A shelf is one row that scrolls sideways and leads to its whole list. A whole list shows as a grid or as a table; the choice is kept for each list while the tab lives.
- AC-15 Feed, For you, Like this, Collection, Wishlist, a radio, an artist or label, a fan's lists and History have the phone's orders (each both ways), chips with their counts, the radio and buyer filters, and where albums start.
  A chip's count is what it would keep alone. While a long list is still being read the counts are of what has been read, and say so.
- AC-16 Covers and rows of a whole list are picked with a checkbox, a run of them with ⇧, all shown with Select all. Picked things can be played, put on a playlist, added to the cart (what can be bought) and downloaded (what is owned). What goes to
  Bandcamp for many goes one at a time, shows how far it is, and can be stopped.
- AC-17 A cover or row dragged onto a playlist in the sidebar is added to it; a queue's and a playlist's rows are put in order by dragging. Everything a drag does is also in the row's menu.
- AC-17a The menu of a cover or row, by right-click or •••: open, open in a new tab, play next, add to the queue, add to playlist, buy or download, wishlist, follow, more like this, mark as heard or not, copy link, and where the phones have them Not for me
  and Doesn't belong.

### Home (5)

- AC-18 Home opens with Carry on, what was playing last with its place, beside one album from For you. Then shelves, the person's own music first and what is new after, as drawn. A shelf with nothing in it, or that needs the server when there is none, is not drawn.
  Home asks Bandcamp for nothing that the pages behind its shelves would not.

### The wishlist (3)

- AC-19 The wishlist opens as a list beside one record: its cover, its tracks with the wishlisted one marked, Buy, Follow, More like this, Playlist and Remove, then shelves More like this and More from the artist.
  The arrow keys play the next and previous wish; a held key plays only the one it stops on, and shelves are read for a wish that stays.
- AC-20 Any track of the record plays without leaving the place in the wishlist; the next wish follows it.
- AC-21 Removing a wish that plays goes on to the next one. Undo brings it back for six seconds.
- AC-22 The grid shows the same wishes as covers, with what they cost together.

### Buying (3)

- AC-23 Buy lists what Bandcamp sells for the record: the track, the album, each physical thing with what is left, the artist's whole discography, each with its least price. One is picked, with an amount, as a gift or not.
  Sold out cannot be picked. What the person owns is not offered.
  While it is read the digital price already known can be bought. If the rest cannot be read, the digital rows stay and one line opens the record on Bandcamp.
- AC-24 An amount under the least price is refused in words before anything is sent. A record with no least price needs an amount above zero, or is taken for free on Bandcamp's own page.
- AC-25 The cart shown is Bandcamp's, as of its last answer: read when the app opens, when the cart is opened and on coming back from a checkout. What was added elsewhere is in it and what was removed elsewhere is not. While a change is on its way its line
  says so; a change Bandcamp refuses puts the line back and says why; a change made on an old copy counts, and the list is put right from the answer.
- AC-26 The cart groups by artist, keeps each line's currency, gives Bandcamp's own total in the person's currency, with shipping and tax where it has them, and offers the album when wished tracks of it cost half of it or more.
- AC-27 Check out opens Bandcamp's own checkout over the app's window, with the same cart and login (the person, 2026-12-17: "Window in the app", after the browser was found to have another cart). Paying is all Bandcamp's: the app puts nothing in the page, reads nothing of it and keeps nothing of it. The host of the page in front is always shown. Only pages over https open, the card's own bank and PayPal among them; a window such a page opens comes on top, and Escape or Close closes that one first. Back at Bandcamp's front page the checkout closes.
- AC-28 When the checkout closes, the app reads the cart and Bandcamp's own list of purchases, and the list again three times within about a minute while something that left the cart is not in it. What is in the list is Owned everywhere and off the
  wishlist; what left Bandcamp's cart leaves this one; with neither changed, all is as before.
- AC-29 After a purchase the app shows what was bought with Download all (AC-30). A gift and a thing with no files are not in it.

### Downloads (4)

The person, 2026-12-16: "in items i own allow download, default to flac but let me select the format … allow me to download multiple tracks/albums at once. this is useful after I buy my wishlist".

- AC-30 Every purchase with files can be downloaded: from its page, its cover, its row, its menu and the player. The button names the format and about how big it is, from the music's length; its arrow lists the
  formats with the sizes Bandcamp gives, and a press there downloads in that one. The format is FLAC until Settings says otherwise.
- AC-31 Many are downloaded with one press: the picked ones, what was just bought, and what was bought in the last sixty days and is not on this Mac. The button gives about how big they are together. If the disk has no room for that
  and the unpacking the app says so and starts nothing; before each file its real size is checked the same way.
- AC-32 The Downloads panel lists what is under way with how far each is, what waits, what failed with Try again, and what is done with Show in Finder. Two files come down at a time, and the rest of the app
  goes on meanwhile. Each can be stopped, or all. A dropped connection or sleep goes on where it was; Try again starts again.
- AC-33 When Bandcamp is still making a file the line says "Getting it ready" and goes on by itself when it is. It is asked again after five seconds, then at twice the wait each time up to a minute, for the two under way only. After ten minutes it has failed.
- AC-34 An album becomes a folder of its tracks and cover under its artist's, a track a file there, in Music / Bandpass or the folder chosen in Settings. Nothing that is there is overwritten: a second
  format goes beside the first. A half-downloaded file is never left where a whole one belongs.
- AC-34a Only music, pictures, text and PDF files are kept from what comes down, none of them runnable, none a link, and every one inside its own folder whatever its name says. Another kind of file is
  left out, and the line says how many were. A link, or a name that leads out of the folder, fails the download and leaves nothing behind. So does an answer that is not the file: a page, or a size far from the one given.
- AC-35 What was not finished at a quit is in the panel at the next start, waiting for a press, and starts again from nothing: only what was bought and in which format is kept, never an address.
- AC-36 Covers and lists show what is on this Mac, and Not downloaded filters the collection. It means: this app brought it down, in some format, and its folder or file is
  still where it was put. The app looks nowhere else on the disk.
- AC-37 The files are the person's, for use anywhere. The app goes on streaming.

### Collection and playlists (4)

- AC-38 Collection opens on shelves: playlists first, then bought recently, never played, artists bought most, whole albums, radios around it, and each year. Everything shows all of it by month; Artists by artist.
- AC-39 Playlists are in the sidebar on every page, and are the phones' own, in both directions.

### Digging (5)

- AC-40 Radio has the person's radios, some to try, and a shelf for each of its kinds; a kind has a shelf for each subgroup. Find a radio searches all of them.
- AC-41 A fan's page shows their collection or wishlist as a whole list (AC-15), what they buy most from, how much is shared, and Follow. Fans lists who the person follows and whom they might.
- AC-42 An album's page lists its buyers, followed fans first, then those with most in common, then Bandcamp's order.
- AC-42a Search, in the sidebar and on ⌘K, shows artists, labels, albums and tracks as Bandcamp finds them, and radios and fans among those Bandpass knows, a shelf each. It searches on Return.
- AC-43 Follow and Unfollow work for artists, labels and fans, and are Bandcamp's own follow.

### Keys, reach and reading (2)

- AC-44 Every control is reached with the keyboard in the order it is read, shows its focus, has a name a screen reader says, and reads at 4.5 to 1 or better. The shortcuts are in the menu bar and in one sheet. Single letters do nothing while text is typed.
- AC-45 The pointer says what can be pressed, dragged, typed in or is off. With Reduce Motion nothing moves by itself.

### Off, and when things fail (2)

- AC-46 A start with no login shows Bandcamp's own login page. Nothing of the app calls Bandcamp before it.
- AC-46a When the login lapses, a band over the window says so with Log in. What plays goes on if it can, what was read stays, downloads wait, the cart is off. After logging in everything goes on where it was.
- AC-46b Settings connects the Bandpass server as the phones do: paste, Connect, its state in words, Disconnect. It also exports and imports playlists, as the phones do.
- AC-47 Without our server the app is the phones' without it: feed, collection, wishlist, cart, downloads, following and playlists work; For you, Radio, Like this, taste and remote control are not drawn.
- AC-48 With no connection, pages show what was last read, marked with when. Nothing is lost that was being typed, queued or put on a playlist.
- AC-49 When one kind of answer from Bandcamp is not understood, only what needs it stops, says so in one line, and the rest of the app works. A buy that cannot be done here opens the record on Bandcamp.
- AC-50 Two switches in Settings turn off media keys and remote control. Log out clears the login in every web view, the cart, what was read, the tabs and their queues, and unfinished downloads; it leaves finished
  files, playlists and settings.

### What is called, and what leaves the Mac (2)

- AC-51 Every call to Bandcamp waits its turn under one pace, the phones', shown in Settings. Part of each hour and day is kept for presses. Files themselves come down outside that pace, two at a time (AC-32).
  A challenge or a refusal pauses all of it and says so.
- AC-52 Nothing that authenticates the person is stored outside the app's own web view, written to a log, or sent to our server: no cookie, no stream or download address, no cart or payment detail. The server's token is sealed as on the phones.
- AC-52a The app runs in the system's sandbox: the network, the Music folder, and a folder the person picked. The build they use cannot be inspected or attached to.
- AC-53 Logs carry kinds, counts, sizes, times and outcomes. No title, name or folder. The app sends no crash or error report anywhere.

## Differences from the phones, on purpose

| Phone | Mac |
|---|---|
| One queue | One a tab |
| Buying opens Bandcamp | A cart; paying opens Bandcamp |
| No files | Downloads |
| Swipes and long presses | Pointer, right-click, drag, keys |
| Home's week numbers | On History |
| Car, share extension, Siri | None |
| Background feed refresh | While the app is open |

## Slices

Each is used before the next is begun.

1. **The phones first**: no play limit of ours (AC-10) and the owner's stream (AC-9). Built, waiting for 038.
2. **A window that plays**: login, sidebar, tabs and their queues, Feed, an album, an artist, the player, keys and menus.
3. **Wishlist and buying**: audition, Buy, the cart, checkout, what comes after it, Follow.
4. **Collection, playlists, downloads.**
5. **Home, radio, For you, More like this, fans, search, history, remote control.**

## Switched off

The app is its own window: quit, it does nothing. Media keys and remote control have switches (AC-50). The browser extension and the phones do not change because the Mac app exists.

## Not in it

Playing the downloaded files in the app. Putting them in Apple's Music app. Downloading a playlist whose tracks are parts of albums as single files: Bandcamp sells and sends purchases. Downloading by itself after a purchase. Several
windows. A mini player window. Discover's shuffle. Radio without a login (037): the Mac opens on the login. The App Store, other people's Macs, and updates by themselves. Writing the cart from two Macs at once.

## The reviews (2026-12-17), what was not taken

- *Cap how many one press may add to the cart or download (project lead).* The person buys a wishlist of a hundred at once and asked for exactly that. One at a time at the phones' pace, and it can be stopped (AC-16).
- *Drop "bought in the last sixty days" (project lead).* It needs no more record-keeping than the mark on a cover does, and it is how what was bought on the phone gets here.
- *Sell only digital and send the rest to Bandcamp (host page, as one of two ways).* The person asked for every format with its price. The release's own page is read for it (AC-23), and the digital rows do not wait for it.
- *A list of the payment hosts the checkout may open (security, host page).* A card's bank asks on an address of its own that nobody can list, and a refused one loses a payment half way; https and the host on show stand in its place.
- *Keep the address of a half file, to go on after a restart (host page, as one of two ways).* It signs the person in. A file starts again (AC-35).
- *Ask before quitting while music plays (UX).* A music app does not.
- *Ask which way to unpack (security).* The criterion says what may be left on the disk (AC-34a), the impl-spec how.

## The gate (2026-12-17, principles read fresh)

| Principle | | Evidence |
|---|---|---|
| DEV-1 | ok | Everything here was asked for, or drawn and approved; Not in it names what was left out |
| DEV-2 | ok | 038's AC-11 is amended in the change that brings AC-10 |
| DEV-3 | ok | No new library |
| QUAL-1, QUAL-3 | ok | Each AC gets its test, written first, in `tasks.md` |
| QUAL-4 | ok | `docs/usability/039-mac-app.md`, a live pass a slice |
| SEC-1 | ok | Drawn as text; names from Bandcamp never make a path by themselves (AC-34a) |
| SEC-2 | ok | The server takes the fan from the token, as today |
| BP-1 | ok | No page of Bandcamp is changed; the checkout is untouched (AC-27); each kind of failure stays where it is (AC-49) |
| BP-3 | ok | AC-35, AC-52 |
| BP-4 | ok | Cart, release page, purchases and files each get an adapter in BPHost with a fixture |
| BP-5 | ok | No code is loaded from anywhere; the sandbox's rights are AC-52a's three |
| BP-6 | ok | AC-53 |
| BP-7 | ok | AC-47, AC-48 |
| BP-9 | ok | Tide's tokens; `design/decisions.md`, 2026-12-17 |
| Background work | ok | AC-51 paces it, AC-33 states the one repeated ask, AC-8 and AC-18 keep a start from reading every page |

GATE: PASS
