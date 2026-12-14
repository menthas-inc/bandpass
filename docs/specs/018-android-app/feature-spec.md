# 018 Bandpass for Android, feature spec

Status: reviewed draft 2026-10-31. Clarified with the person in two rounds, then reviewed by four reviewers (project lead, UX, host page, security), with all findings folded in below. Product-level; the how is in `impl-spec.md`.

Sources:
- The design: `design/android/tide/` (README, `tokens.json`, `Tide.html` frames 01 to 17, `icons/`), which answers `design/android/HANDOFF.md`.
- Feasibility: the Android app entry in `docs/tech/decisions.md` and the spike in `android/`.
- Bandcamp's ground truth: `research/feed/FEED_REFERENCE.md`, `research/fan/FAN_REFERENCE.md`, `research/wishlist/WISHLIST_REFERENCE.md`, `research/band/BAND_REFERENCE.md`, `research/following/FOLLOWING_REFERENCE.md`, `research/search/SEARCH_REFERENCE.md`.
- Behaviour the phone keeps from the extension: 003 (the feed's orders, range, filters, who bought), 004 (the player, the queue, the free-play limit), 005 (the wishlist heart), 008 (followed bands and their releases), 011 (heard, unplayable tracks), 013 (a collection in any order, read a hundred at a time).

This spec does not amend the extension's specs. The extension and the app share nothing at runtime, and nothing syncs between them: heard records, play counts and remembered choices stay separate on the desk and on the phone.

## Why

The person digs Bandcamp at the desk with Bandpass and on the phone without it. Chrome on Android runs no extensions, so on the phone the feed is Bandcamp's own, the player stops when the screen does, and nothing Bandpass adds is there. Most listening happens away from the desk: walking, in the car, with the screen off.

A personal app fixes that. It is installed on one Pixel 9 through adb and never published. It is Bandpass's own app from the first screen, not a reflow of Bandcamp's pages: Bandcamp is where the music, the feed and the wishlist come from, as the person, from inside the app.

## Slices

v1 ships in three slices. Each closes with its own live pass on the phone before the next starts. Every AC below carries its slice.

- **A: listen to the feed.** Login, the feed store and its refresh, the feed with Unheard only and Albums only, the album, the player, mini player, queue, notification and lock screen, hearts, the admin screen.
- **B: everything to dig with.** The feed's full orders, range and filters; Owned and Wishlist; search; artist, label and following; the slow orders.
- **C: keep and drive.** Playlists and the top three; Android Auto; the playlist actions on the notification and in the car.

## What

1. **Who and where.** One person, one phone (Pixel 9, Android 17), one Bandcamp account that logs in with email and password. The app is dark only and portrait only, and is drawn as Tide. Every colour, size and type value comes from `tokens.json`, never a literal.
2. **Logging in.** On first open the app shows Bandcamp's own login page inside the app, once. The session stays inside the app's Bandcamp web view: Bandpass never sees or keeps the password, and the session is never copied, backed up or logged. When the session lapses, every screen that needs it gives way to a full-screen "Log in to Bandcamp again" (one button). Logging in returns the person to where they were. What is already loaded keeps playing, but the next track cannot start until the person logs in again. In the car, the app says "Log in on your phone" and stops browsing.
3. **Home** (frame 01) is the hub, with no bottom bar: a search field; the feed card (how old the feed is, the three newest covers, Play the feed); Owned, Wishlist and Playlists with their counts; Following (artists and labels, with its count); and a gear that opens the admin screen. Every other page is a full screen on a back stack with predictive back.
4. **The feed** (frames 05, 06): the person's Bandcamp feed as list rows (cover, title, artist, the story line: a new release, or supporter thumbs with the fans the person follows first, "and N others · K you follow", a heart and a play), with a result line ("47 of 312 stories"). A press on a row opens its album with the story's track highlighted. Random is one of the orders: it holds still until pressed again, which reshuffles, and in the car it changes daily. An album's row also has Add to queue beside its play; a track's leaves that place empty. Every row says whether it was heard, on the art's corner (the person, 2026-11-17): the headphones with a check on the brand's ochre once heard; before, the bare headphones in muted, and a press marks the row heard, so Unheard only hides it. The album's tracks go next, behind anything added before them, and with nothing queued they start. Above the list: the order button, the range (24h · 7d · 30d · All), the filter sheet and the live filter chips with the count each keeps. The sheet (frame 06, less Mark all as seen) holds the desktop rail's vocabulary:
   - the orders, each running both ways;
   - the range;
   - the filters: Unheard only, New releases only, Not in my collection, Purchasable, Albums only;
   - Who bought: fans with counts, All · None, Everyone else;
   - Rebuild feed.

   The header says how old the feed is ("Updated 12 min ago") and has a refresh. There is no "seen": a story counts as heard once any of its tracks has played, and Unheard only hides it (the person, 2026-10-31).
5. **The feed lives on the phone and grows.** The app keeps the person's feed on the device, one entry per item (the desktop's rule: the same release in several stories is one entry, with every story's supporters). A refresh reads from the newest story back until it reaches the stories already held (a new story about a held release only freshens that entry). It appends what is new, then fetches what the orders and filters need for the new items only: each one's release details and buyer list, plus the person's collection summary and the fans they follow. Nothing already held is read again by a refresh.
   - **Caps.** A refresh that does not meet a held item within its page cap stops there, keeps what it read, and draws one line where the gap is: "Older stories not loaded · Load". Load, or Rebuild feed, walks the rest at the background pace.
   - **The first fill** reads the last 30 days, resumable across runs.
   - **Retention.** The store holds at most 20,000 items; the oldest go first.
   - **When it runs.** In the background on the phone's schedule, on open, and while music plays. The phone decides when background work runs, so the feed always says how old it is and nothing waits on the background.
6. **Album** (frame 11): full screen. The cover, title, artist (opens the artist), label (opens the label), year · tracks · length. Play, the album's heart, Add album to a playlist. Each track row has its number, title, duration, heart and add-to-playlist; the playing row is drawn in the accent. Unstreamable tracks are dimmed with their caption ("Preorder", "Play limit reached") in muted text, cannot be played or added, and keep their heart.
7. **Artist and label** (frames 12, 13).
   - **Artist** (frame 12, a grid): photo, name, location, and the label of the newest release; Play all. Each release shows its year and whether the person owns it.
   - **Label** (frame 13): the same, plus a row of its artists; its releases are a list.
   - **Both:** orders Newest first, Supporters, Fans you follow (each both ways); filters Unheard only, Albums only, Not in my collection.
8. **Following.** The artists and labels the person follows, as a list with name and photo. A press opens the artist or label page. The orders are Name, Followed most recently, and Most recent release, each both ways. Most recent release needs each band's discography: it is a slow order (item 11), and what is read is kept so the order is instant next time. No follow or unfollow controls.
9. **Search** (frame 10): Bandcamp's search as the person types, with the chips All · Artists · Albums · Tracks · Labels. It answers about a third of a second after the last keystroke, from two characters on, with up to fifty results (Bandcamp's cap; no paging). A band or label opens its page; an album opens its album; a track row plays and has its heart and add-to-playlist.
10. **My collection** (frames 07 to 09), one page with Owned, Wishlist and Playlists.
    - **Owned and Wishlist** are read when the person opens them, never in the background, a hundred items per call. The first read takes the whole list, with "Reading 300 of 1,646" and Stop. After that only what is new since the last read is fetched (newest back until a known item), and the list is kept for thirty days.
    - **Owned**: a two-column grid with a play on each cover; orders Purchase order, Supporters, Bought by fans you follow; filter Albums only.
    - **Wishlist**: list rows with the type, the streamable track count and the price (information only); orders Date added, Supporters, Bought by fans you follow; filters Purchasable, Albums only. A filled heart removes the item, and a preorder cannot play.
    - **Playlists**: see item 15.
11. **Slow orders.** Bought by fans you follow on Owned, Wishlist, Artist and Label, Supporters on Artist and Label, and Most recent release on Following, need a call per item. (Supporters on Owned and Wishlist needs none: the list itself carries the count, as built 2026-11-01.) Each is read only when the person chooses that order, at the background pace, with a progress line under the controls ("Reading 120 of 312") and Stop. One press reads at most 800 items, with "Read the next 800" while any are missing. What is read is kept. Known items sort first and unknown ones after, in either direction. Nothing is read ahead for them.
12. **Playing** (frames 02, 03).
    - **Mini player and player.** A floating mini player above every page expands into the player, the cover moving with it. Swipe down, the chevron or back collapses it.
    - **The player.** The cover and title fill the top half; the lower half holds everything that can be pressed:
      - the source ("Playing from your feed");
      - artist and album as links;
      - the heart;
      - the scrubber: Material's own wavy progress, which seeks like a slider;
      - previous · play · next;
      - the top three playlists as buttons, with ••• for the rest;
      - the queue.
    - **Starting.** A play press shows a thin progress ring on the control that started it until sound starts. Moving on to the next track never shows the ring: the next track is ready before the current one ends.
    - **Failure.** A stream that fails to start or drops mid-track shows "Couldn't play this track · Retry" on its row and in the player. One retry is made, then the queue moves on.
    - **In the background.** Audio keeps playing with the screen off and the app in the background, and follows Android's audio focus (a call pauses it).
13. **The queue** (undesigned). A full-height sheet from the player shows the source line, the playing row, what follows in order, drag to reorder, remove one, and Clear; back closes it. Playing a feed, an album, a list or a playlist queues what follows it in the order shown. A press inside an album (Play, or a track) is the exception (the person, 2026-11-17): the album from that track goes right after the playing item and the rest of the queue stays, so the list it was opened from carries on after the album; a second press in the same album takes the first one's tracks out, played or not, before inserting, and the list's own row for the album stays. Unplayable tracks are skipped. The queue and the position survive the app being closed or killed and resume where they were, paused, with streams fetched again.
14. **The heart.** A heart on an album wishlists the album. A heart on a track wishlists that track only. The heart on now playing (player, mini player, notification, car) is the playing track's.
    - **Look.** Outline means not on the wishlist; filled means on it.
    - **Pressing.** It fills on press, drawn at half strength until Bandcamp answers. On failure it goes back to the outline with "Couldn't update your wishlist · Retry".
    - **Everywhere.** The same state shows on every surface that draws that item.
15. **Playlists** (frames 04, 09; slice C). Bandpass's own, on the phone. Bandcamp has playlists too, but they hold only items from the fan's collection and are made and edited only in Bandcamp's mobile app, so a feed or wishlist track could never go in; the person chose Bandpass's own and to ignore Bandcamp's (2026-11-02). A sync with the extension may follow, so each playlist keeps an id of its own.
    - **What one is.** A name and an ordered list of tracks; it plays like an album.
    - **Adding.** Add to playlist opens a half sheet: New playlist (named inline, and the track goes in on create), the top three, then the rest by most recently added to. The sheet stays open, so a track can go into several. In the app an add shows "Added to Road trip · Undo" for about four seconds. Everywhere, pressing a filled playlist control again removes the track.
    - **Managing.** A long press on a playlist row opens Rename and Delete; Delete asks first.
    - **Top three.** One ordered list shared by the player, the notification and the car. By default it is the three most recently added to, drawn oldest playlist first, so an add to one of the three moves nothing and a slot always matches the Playlists tab. Once the person drags in the Playlists tab it is pinned and stops following recency.
    - **Over time.** A track whose release later becomes unplayable stays, dimmed. Playlists can be exported to a file and imported from one in the admin screen, since they exist nowhere else.
16. **The free-play limit.** Where Bandcamp limits free plays of a track (unowned releases), the app counts its own plays and stops offering the track at the limit: the row reads "Play limit reached" and the queue skips it. The count is the phone's own, so the desktop's plays and Bandcamp's own players are not in it. It is a courtesy to the rule, not an enforcement of it.
17. **Heard.** A track played in the app for at least three seconds is heard (the desktop's rule), and so is the story or release it belongs to. Unheard only hides what is heard, on the feed, the artist and the label. Heard starts empty on the phone: there is no history from the desktop.
18. **Lock screen and notification** (frame 17): the system's media controls show the cover, title and artist, previous · play · next, and two actions of our own: the heart, and Add to playlist 1. Each shows its state: a filled heart; a check and "In <name>" when the track is already in that playlist. Pressing again undoes it. With no playlists, the playlist action is absent. In slice A only the heart is there.
19. **Android Auto** (frames 14 to 16; slice C).
    - **Browsing.** Four tabs: Playlists (first), Feed, Wishlist, Owned. Each opens releases or playlists, then tracks, at most a hundred items per level. The Feed tab follows the order, range and filters chosen on the phone.
    - **Voice search.** "Play …" plays the best match.
    - **Now playing.** Four actions of our own: the heart, then the top three playlists. They are labelled with the playlists' names and drawn with the numbered playlist icons, so they stay apart where the car shows icons only. The car decides how many fit, and the last ones drop first.
    - **Who may connect.** Only Android Auto and the system's own media controllers can browse or press anything.
20. **The admin screen** (undesigned; the gear on Home).
    - **Pacing.** How many calls ran today and this hour, against their caps; whether calls are paused after a refusal from Bandcamp, and until when; Reset, which clears the pause and the counters.
    - **Background.** Refresh on or off; off stops it at once, and the feed keeps showing its age.
    - **Data.** Export and import playlists.
    - **Account.** Log out ends the Bandcamp session only: everything the app keeps stays (the person: a logout is for testing).
    - **About.** The version.
21. **Pacing** (the person, 2026-10-31). The app calls Bandcamp at the desktop's pace:
    - one call at a time;
    - background work at least two seconds apart, the person's own presses one second apart;
    - at most 2,000 calls an hour and 5,000 a day.
    
    A refusal for too many requests (429) stops every call for three hours, then resumes. An answer that is a Bandcamp challenge or not the expected kind of answer reloads Bandcamp's page once and pauses the run that met it; the next run tries again. The admin screen shows all of it and can reset it.
22. **States.** Every screen draws its own:
    - **Loading.**
    - **Empty:** says what is empty and offers the one action that fixes it ("Clear filters", "New playlist").
    - **Offline or failed:** "Couldn't refresh · Retry" at the top, with the last data kept.
    - **Paused:** "Paused by Bandcamp's limit until 18:40", with the last data kept.
    - **Bandcamp changed:** "Bandcamp changed something: this can't be read right now" when an answer no longer has the shape Bandpass knows, with the last data kept.
    - **Search** also shows a quiet in-flight state while it waits.
23. **Accessible.** Every icon-only control has a spoken label naming the item and its state ("Wishlist Regrowth, on your wishlist"). Every control is at least 48 dp to the touch, whatever its drawn size. Drag handles also offer move up and move down. The player announces the title, the artist and the position. With system animations off, the player opens without the shared motion, the wave draws flat, and the ring is static.

## Acceptance criteria

The criteria are written against the design's frame numbers. A UI criterion passes on the Pixel 9. `[A]`, `[B]` and `[C]` name the slice.

Session and safety:
- **AC-1 [A]** First open shows Bandcamp's login page inside the app. After a successful login the app opens Home. The session survives the app being force-stopped, updated with `adb install -r`, and the phone restarting.
- **AC-2 [A]** Every request to bandcamp.com runs inside the app's Bandcamp web view. The session exists only in that web view's own cookie store. No cookie, crumb or signed stream URL is ever written to the app's own storage, a log, a notification, media metadata or a backup. The only thing that crosses to the native player is the resolved audio URL on Bandcamp's media host, held in memory for that play.
- **AC-3 [A]** When a call answers as logged out, the next screen that needs the session shows "Log in to Bandcamp again". Logging in returns to where the person was. Audio already loaded continues, and no new track starts until then. **[C]** In the car, the same state reads "Log in on your phone".
- **AC-4 [A]** The installed build is release-signed and not debuggable. The app's data, including the web view's cookie store, is excluded from cloud backup and device transfer. The app ships no analytics and no crash reporter. Its logs carry ids, kinds, counts, latency and outcomes only, never a title, artist, name, tag or URL (BP-6).

Feed:
- **AC-5 [A]** The feed shows its items as rows with cover, title, artist, story line, heart and play, and a result line. The story line puts the fans the person follows first and reads "and N others · K you follow".
- **AC-6 [A]** A refresh with N items held and M new items reads feed pages back to the newest stories already held, adds exactly M entries, and makes release-details and buyer-list calls for those M only. A new story about a held item updates that item's date and supporters with no call. A held item is never re-read by a refresh. A refresh that meets no held item within its page cap keeps what it read and draws "Older stories not loaded · Load" at the gap. The first fill covers the last 30 days and resumes across runs. Past 20,000 items, the oldest are dropped.
- **AC-7 [A]** The feed header and Home's feed card show the age of the last refresh, and the refresh button refreshes now. Opening the app refreshes if the feed is older than five minutes.
- **AC-8 [A]** With background refresh on, the refresh runs as a background job without the app open (forced through `adb shell cmd jobscheduler run` in the test, and observed once over a night in the live pass). Opening the app afterwards shows the new items and their orders and filters without a call first. Owned and Wishlist make no background calls. Background refresh off stops the job.
- **AC-9 [A]** Unheard only hides items with any track heard; Albums only hides tracks. **[B]** Each of the five filters toggles in place, combines with the rest, and shows how many items it alone keeps. Who bought lists the fans in the held items with counts, All · None, and Everyone else. A combination that keeps nothing says so and offers Clear filters.
- **AC-10 [B]** Each order runs both ways: the chosen one pressed again flips it, and its arrow and spoken name say which way. Ties keep the feed's own order. The range limits items by story date; a range reaching past what is held walks back at the background pace with a progress line and Stop. Rebuild feed reads the feed again from the newest page.
- **AC-11 [B]** The chosen order, range and filters are remembered across launches. Until the person chooses one, the feed opens on the last seven days (the person's call, 2026-11-02).

Release, artist, label, following, search:
- **AC-12 [A]** A row press opens the album with the story's track highlighted and scrolled into view. Unstreamable tracks are dimmed, with their caption in muted text; they cannot be played or added, and they keep their heart.
- **AC-13 [B]** The artist page shows its releases as a grid with year and owned mark, and the label of its newest release. The label page shows its artists and its releases as a list. Their orders and filters behave as AC-9 and AC-10.
- **AC-14 [B]** Following lists every followed artist and label, ordered by Name, Followed most recently, or Most recent release, each both ways. Most recent release is a slow order (AC-17), and its reads are kept. A press opens the artist or label page.
- **AC-15 [B]** Search sends one request at least 300 ms after the last keystroke, from two characters on, with one request in flight; a newer keystroke cancels the older request. The chips filter All · Artists · Albums · Tracks · Labels, and Labels shows only bands marked as labels. At most fifty results show. A result opens or plays as item 9 says. No results says so.

Collection:
- **AC-16 [B]** Owned and Wishlist are read only when opened, a hundred items per call: the whole list the first time, with progress and Stop; afterwards newest back until a known item. A whole read cut short (Stop, a failure, the app closed) goes on from the page it reached at the next open, then reads newest back once for what arrived meanwhile; leaving the screen does not stop it (2026-12-14). They are kept thirty days. Their orders and filters are item 10's. A filled heart on Wishlist removes the item.
- **AC-17 [B]** Choosing a slow order reads the missing items at the background pace, at most 800 per press, with "Reading k of n", Stop, and "Read the next 800". Known items sort first and unknown ones after. No call is made for a slow order before the person chooses it.

Playing:
- **AC-18 [A]** A play press shows the progress ring until sound starts. Auto-advance to the next track never shows it.
- **AC-19 [A]** Audio continues with the screen off and the app in the background, pauses for a phone call, and resumes after.
- **AC-20 [A]** The mini player shows on every page while something is loaded and expands into the player. Swipe down, the chevron and back collapse it. Back from a sheet dismisses the sheet. Back from Home leaves the app. The login page cannot be escaped to anything but Bandcamp's login. Each back shows the predictive animation.
- **AC-21 [A]** The scrubber shows the position and seeks by drag and by spoken set-progress. Previous, play/pause and next work from the player, the mini player, the notification and the lock screen; **[C]** and the car.
- **AC-22 [A]** The queue sheet shows the source, the playing row and what follows, and supports reorder, remove and Clear. The queue, the current track and its position survive the app being killed, and the next open resumes there, paused.
- **AC-23 [A]** A stream that fails shows "Couldn't play this track · Retry". One automatic retry is made, then the queue advances.
- **AC-24 [A]** A track whose free plays are used up (counted on the phone) reads "Play limit reached", cannot be played, and is skipped by the queue.
- **AC-25 [A]** A track played for three seconds is heard, together with its release and story.

Hearts and playlists:
- **AC-26 [A]** The album heart wishlists the album only, and a track heart that track only. The heart on now playing is the playing track's. Each fills on press, shows pending at half strength, settles on Bandcamp's answer, and reverts with "Couldn't update your wishlist · Retry" on failure. A stale page token is renewed and the call retried once before it counts as a failure. A heart's state agrees on every surface showing that item.
- **AC-27 [C]** A playlist can be created, renamed, reordered and deleted (with a confirm). Tracks can be added from any track row, the player, the notification (playlist 1) and the car (playlists 1 to 3), and removed by pressing a filled playlist control again. In the app, Undo is offered for about four seconds after an add.
- **AC-28 [C]** The top three follows recency until the person drags in the Playlists tab; after that it is pinned. The player, the notification and the car always show the same three, in the same order.
- **AC-29 [C]** Playlists survive restarts and `adb install -r`. Export writes them to a file the person chooses; import reads that file back, adding any playlist not already present by name. They are never sent anywhere else.

Platform surfaces:
- **AC-30 [A]** The notification and lock screen show cover, title, artist, previous · play · next, and the heart, reflecting the current track. **[C]** They add "Add to playlist 1" with its state, absent when there is no playlist.
- **AC-31 [C]** Android Auto (on the Desktop Head Unit at least) lists the app with Playlists, Feed, Wishlist and Owned. Each opens to playable tracks, at most a hundred items per level, and the Feed tab follows the phone's choices. Voice search plays the best match. Now playing shows the heart and the top three in that order, with the numbered icons. A browse or action from any app other than Android Auto and the system's media controllers is refused.

Pacing, admin, states:
- **AC-32 [A]** Calls run one at a time, background at least 2 s apart, presses at least 1 s apart, at most 2,000 an hour and 5,000 a day. A 429 stops every call for three hours. A challenge or an unexpected kind of answer reloads Bandcamp's page once and pauses that run. None of these loop.
- **AC-33 [A]** The gear on Home opens the admin screen. It shows today's and this hour's calls against their caps and any pause with its end time. Reset clears them. The background toggle takes effect at once. Log out ends the session and keeps all data; logging in again finds it as it was. The admin screen shows the version. **[C]** It offers playlist export and import.
- **AC-34 [A for the feed, album and player; B for the rest]** Every screen draws its loading, empty, failed, paused and "Bandcamp changed" states as item 22 says, and keeps the last good data under a failure.
- **AC-35 [A]** Every icon-only control has a spoken label with item and state. Every touch target is at least 48 dp. Drag handles offer move actions. With animations off, motion is replaced as item 23 says.

## The principles, read for an app

The constitution was written for an extension on someone else's page. For this app:
- **BP-1.** There is no host page: the app never changes bandcamp.com for anyone, including the person's browser, so "switch-off restores the page" has nothing to restore. The app's only writes to Bandcamp are a wishlist heart the person pressed. A failure in one screen or call stays in that screen.
- **BP-3.** The session never leaves the app's Bandcamp web view: no copy, no backup, no debugger, no log. The native player gets only the resolved media URL, in memory. There is no server.
- **BP-4.** Every Bandcamp endpoint lives in one adapter package of the app, with contract tests against fixtures from `research/`. Each endpoint is probed in the phone's web view before the screen that needs it is built.
- **BP-5.** The app asks only for what it uses: internet, notifications, the foreground media service, and the Android Auto declaration. No code loads from anywhere at runtime.
- **BP-6.** No analytics, no crash reporter, and no content in logs, notifications' extras or anything handed to other apps.
- **BP-8.** Nothing that must survive lives only in memory. The queue, the feed and the pacing state are stored, and background work runs through the phone's job scheduler.
- **QUAL-4.** The live pass is on the Pixel 9 through adb, scenarios in `docs/usability/018-android-app.md`; Android Auto passes on the Desktop Head Unit at least.

## The off story

There is no host page to protect: the app never changes bandcamp.com. The things that can go wrong, and what the person sees:
- **Bandpass fails.** One screen or call failing shows that screen's error state and keeps its last data; the player and the other screens carry on. A crash never loses playlists.
- **Bandcamp changes something.** The answer that changed shape gives the "Bandcamp changed something" state where it is read; the rest keeps working.
- **Bandcamp says slow down.** Everything pauses for three hours, says so, and resumes on its own; the admin screen can reset it.
- **The person stops using it.** Uninstalling removes everything the app kept, playlists included unless exported. Logging out ends only the session. Bandcamp's own app and site are untouched either way.

## Out of scope

- ~~Recommendations (For you).~~ Built as spec 021 (2026-11-19), which also adds Not for me: the feed leaves out what is in it, and its filter sheet gains "Hidden N · Clear" as the last row of Filters (item 4).
- Cart, checkout, downloads, gifting.
- Following or unfollowing anything, fan pages, other fans' collections.
- Sync with the desktop or any server: heard records, play counts and choices stay per device.
- "Seen" and Mark all as seen: heard replaces them on the phone.
- Light mode, landscape, tablets, other phones, publishing to a store.
- The app icon's adaptive and monochrome layers (still to be drawn; a placeholder is fine).
