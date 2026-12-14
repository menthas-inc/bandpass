# 021 For you and Not for me on the phone, feature spec

Status: reviewed 2026-11-19 (project lead, UX, host page, security), the person's nine answers and the reviews folded in; gate passed the same day (recorded in `impl-spec.md`). Product-level; the how is in `impl-spec.md`. Builds on 006 (the server: the nightly list, the Not for me set, the listen log) and 018 (the phone app, Tide). It is the slice 006 left out, "A recommendations screen on the phone", and slice D's "Not on the phone: it has no Not for me yet."

## Why

The server builds one recommendation list a night for the person, and only the laptop can show it. The Not for me list syncs between browsers, and the phone, where most listening happens, neither reads nor writes it: a release hidden at the desk still plays from the phone's feed, and nothing heard on a walk can be waved away.

## Who

The person, on the sideloaded app, with a token pasted (006 AC-9). Without a token nothing in this spec is drawn and nothing is sent.

## The person's answers (2026-11-19)

1. **Where:** a card on Home, opening its own screen.
2. **The words on a row:** the server's list carries them (title, artist, art); the phone does not read Bandcamp to draw the list.
3. **What Not for me hides on the phone:** the recommendations and the phone's feed.
4. **How a row is hidden:** swiped away, with an Undo in the app's notice.
5. **Filters:** Unheard only, New to me, New releases only. (Purchasable was not chosen.)
6. **Managing the set:** one line, "Hidden 12 · Clear". Hidden fans are kept and synced, never drawn.
7. **A row:** the feed's row, with the server's reason in place of the story line.
8. **Plays from this list** go to the listen log tagged with the list they came from.
9. **Where the words come from** (the same day, after the reviews; the BP-3 reading the gate left open): "let's go with your recommended option A". Option A as it was put to them: "From fans' collection rows: title, artist, art and band are copied from any archived fan page that lists the album, kept by album only, never beside a fan id." So the reading stands as the person's decision: an album's own catalogue fields, read from the archive, may be served inside a fan's own list, and BP-3's text is not edited.

## What

1. **The card on Home.** Under the Feed card and drawn the same way: "For you", the list's note (item 9), a count line, the first three covers, and **Play For you**. The count line is how many albums are unheard, or the screen's own result line ("47 of 200 albums") while a filter is on, since the button plays what the screen shows. A press on the card opens the screen. With no list to draw, the card holds the note alone: no covers, no button, and never a Retry (that is on the screen). Not connected, the card is not drawn.
2. **The screen.** A full screen on the back stack, as Owned is. From the top: the title, the list's note, the filter button with the live filter chips and the count each keeps, the result line ("47 of 200 albums"), then the rows in the server's order, best first. There are no orders and no range: the list is the server's ranking for one night. The total in the result line counts the albums that can be drawn (item 4).
3. **A row** is the feed's row (frame 05): the cover with the heard mark on its corner (a press marks it heard), the title, the artist, the server's reason where the story line is ("bought by fans who buy what you buy"), the heart, Add to queue and play. A press on the row opens the album with its lead track highlighted. The heart is the album's, and is Bandcamp's own wishlist write, as everywhere.
4. **What the list holds.** Albums only, at most 200. An album is drawn only when the list holds everything a row needs: its title, its band and its lead track; one without is left out and not counted. Always left out, whatever the filters say: what the person owns or has on the wishlist (as the phone last read it), and everything in Not for me.
5. **When a row moves.** A filter or a heart never takes a row away while the screen is open: an album hearted here, and the playing row under Unheard only, stay until the screen is next opened or play moves on. Not for me is the one thing that removes a row at once, and the result line's two numbers drop with it; Undo puts the row and both numbers back.
6. **Playing.** A row's play starts that album's lead track, and the rows after it, as shown, follow as their lead tracks; the player's source line reads "Playing from For you". **Play For you** on Home starts at the first row the screen would show, filters included. The lead track is the album's featured track, as Bandcamp names it (the phone's rule everywhere; the desktop's 014 rule, most bought on its own first, is not used here). A lead track that no longer streams fails as any track does (018 AC-23): one retry, then the queue moves on. Everything else about playing is 018's.
7. **Filters**, in a sheet like the feed's (frame 06), remembered across launches:
   - **Unheard only** hides an album with any track heard, on any device.
   - **New to me** keeps only bands the person has nothing from, owned or wishlisted, and does not follow (the extension's rule). It uses what the phone already holds, the collection summary and the followed list as Following last read it, and reads nothing itself.
   - **New releases only** keeps the albums the server's list marks as new.
   - A combination that keeps nothing says so and offers Clear filters.
   - The last row of the Filters section is **Hidden 12 · Clear** (item 9).
8. **Not for me.**
   - **Hiding.** A swipe from right to left takes a row out of the list at once. Under the sliding row the words "Not for me" show. The app's notice then reads "Hidden Regrowth" with **Undo**, for as long as the playlist add's notice stays. Undo restores that album where it was. A second swipe replaces the notice, so Undo always restores the album the notice names.
   - **Not a back gesture.** A drag that starts in the system's edge strip is the system's back, as on every screen, and hides nothing. A swipe hides only when it started outside that strip and passed half the row's width.
   - **Without the gesture.** A screen reader gets "Not for me" as a named action on the row, beside Add to the queue and Mark as heard; the heart is a control of its own on the row, as on the feed's; the row's own press still opens the album. The result is spoken once, by the notice. With animations off the row leaves without the slide.
   - **What it hides on the phone.** The For you list, the feed, Play the feed, and the car's Feed tab (which follows the phone's feed). A feed item is hidden when it is in the set, or when it is a track whose album is. Search, the artist and label pages, Owned, Wishlist, playlists and what is already in the queue are not touched: a hidden album still opens and plays from those.
   - **Only from For you.** A row can be hidden from the For you screen and nowhere else on the phone.
   - **Local first.** A hide is stored on the phone and takes effect at once, with the server reachable or not; it goes up with the next sync.
9. **The set, shared.** The phone's Not for me set and the extension's are one set (006 AC-29): a hide or an undo made on either reaches the other at its next sync. The set also holds fans hidden in the extension; the phone keeps and syncs them untouched and never draws them. **Hidden 12** counts everything in the set, releases and fans. **Clear** asks first, "Clear all 12 hidden releases and fans? This clears them on every device.", and then empties the set everywhere, except what another device hid in the meantime. The same line stands in the feed's filter sheet, in the same place, so a feed that is missing something can say why. With nothing hidden the line is not drawn.
10. **The list's age, in the extension's words** (006 AC-22, AC-24). The phone asks the server for the list when the app comes to the front and when the screen opens, keeps the last one it got across restarts, and shows it with the server unreachable. The note reads:
    - nothing, for a list built in the last three days;
    - "Last built 12 Nov" for an older one;
    - "Last built 12 Nov, the server did not answer" for a kept copy shown because the server did not answer;
    - "No list yet." when the server has none for this fan, or none of its albums can be drawn;
    - "The server did not answer" with Retry when there is no kept copy either;
    - the Sync section's own lines when the token is the problem ("Not connected. That token no longer works.", "This token belongs to another Bandcamp account."). A list built for another fan is never kept or shown.
11. **Where a play came from.** A play started from this screen (a row's play, Play For you, a row's Add to queue) is logged with the list's code and sent with the listen log (006 AC-30). The code is a constant in the app, the same one the extension uses for this list, since it names the list and not the device. Every other play on the phone goes up with no list, as today.
12. **The server's part.** The nightly adds to each album in a fan's list that album's own catalogue fields: its title, its artist, its art id and its lead track id, and its band id where the list had none. They come from the crawl's archive: the release's own answer where the archive holds one, else the same four fields of the album as a collection or wishlist page listed it. Nothing about the fan whose page it was is read or kept, an item marked private or hidden is never a source, and no URL of any kind is taken. The fields travel only inside the fan's own list. They are never written into a dataset release, which stays free of text, and never into a log. The list already says which albums are new. The extension reads the list as before and ignores the new fields.
13. **States.** Loading (the first fetch). Each line of item 10. Filters keep nothing ("Clear filters"). Everything in tonight's list is owned, wishlisted or hidden ("Nothing left in this list. It is rebuilt every night."). Not for me full ("Not for me is full. Clear it in the filter sheet."). Bandcamp's own states on a heart or a play are 018's.
14. **Accessible.** Every control has a spoken label with the album and its state; every touch target is at least 48 dp; the row's actions are offered by name (item 8).
15. **For a second list.** The row and the list screen take any list of albums with a reason and a heading line of their own, so 020 (Like this on the phone) can draw its answer with them.

## Acceptance criteria

A UI criterion passes on the Pixel 9.

The list:
- **AC-1** Connected, Home shows the For you card under the Feed card with the note, the count line, three covers and Play For you; a press opens the screen. The count line is the unheard count, or the screen's result line while a filter is on. With no list the card holds the note alone. Not connected, the card is absent and no request leaves for the server (006 AC-13).
- **AC-2** The screen shows the list's albums in the server's order, each as the feed's row with the reason line, and a result line counting shown and drawable. An album without a title, a band id or a lead track id is not drawn and not counted. Owned, wishlisted and Not for me albums are never drawn. A row press opens the album with the lead track highlighted; the heard mark's press marks the album heard.
- **AC-3** Opening the screen, scrolling it, and toggling any of the three filters make no call to a bandcamp.com endpoint. Covers load from Bandcamp's image host for the rows on screen, as the feed's do. Bandcamp is called only for a press: a play, an open album, a heart, Add to queue.
- **AC-4** The list is asked for when the app comes to the front and when the screen opens, with the kept copy's tag, so an unchanged list costs no body. No more than one request a minute is made, the Retry included, and that limit survives a restart; from the background triggers, no more than one an hour. The kept copy survives a force-stop and a restart and is drawn with no network.
- **AC-5** The note reads exactly as item 10 says for each of: a fresh list, one over three days old, a kept copy with the server away, no list (404), a list with no drawable album, no copy and no answer (with Retry), a refused token, another account's token. An answer over 1 MB is not read. One of another shape, with over 200 albums, or naming a fan other than the connected one, is dropped whole with one logged line (the outcome and the answer's size) and the kept copy stays. A field the phone does not know is ignored.
- **AC-6** Unheard only, New to me and New releases only each toggle in place, combine, show the count each alone keeps, and are remembered across launches. The playing row is not removed by Unheard only, and a hearted row is not removed, until the screen is next opened. A combination that keeps nothing offers Clear filters. A list with every album owned, wishlisted or hidden reads "Nothing left in this list. It is rebuilt every night."

Playing:
- **AC-7** A row's play starts the album's lead track with the rows below it, as shown, queued as their lead tracks, and the source line "Playing from For you". Play For you starts from the first row the screen would show, filters included. Queuing the list makes no Bandcamp call; each track is read when it is about to play, as the feed's are.
- **AC-8** A play started from this screen is written to the listen log with the list's code and sent with it; a play started anywhere else has none. The code is a constant, never read from an answer, and the shared wire fixture holds a play that carries it, which the server's test takes.

Not for me:
- **AC-9** A right-to-left swipe that starts outside the system's edge strip and passes half the row removes the row at once and shows "Hidden <title>" with Undo; Undo restores it in place. A drag from the screen's edge navigates back and hides nothing. A second swipe replaces the notice, and its Undo restores the second album. The hide survives a restart with no network. TalkBack offers "Not for me" on the row and speaks the result once.
- **AC-10** A hidden release is absent from For you, the feed, Play the feed and the car's Feed tab; a feed track whose album is hidden is absent too. It is still found by search and still opens and plays from an artist page, Owned, Wishlist, a playlist and the queue. *Superseded 2026-12-13 (the person): Not for me hides nothing and the sheets have no Hidden line; it only teaches the lists (design/decisions.md).*
- **AC-11** The set syncs both ways with the server's (006 AC-29), with every sync the phone already runs; a fault in this part holds back no other part of the sync, and none of theirs holds this one back. In it the phone sends what was hidden and what was restored or cleared here, and takes the whole set back. A hide made on the laptop is gone from the phone's lists after the phone's next sync (it runs when the app comes to the front, at most once a minute); one made on the phone is gone from the laptop's after the extension's next sync. What the person hides or restores while a request is out is kept and goes up next time.
- **AC-12** Hidden fans received from the server are kept, sent back unchanged and counted, and nothing on the phone draws or uses them.
- **AC-13** "Hidden N · Clear" is the last row of the Filters section in the For you sheet and the feed's sheet while N is over zero, N counting releases and fans. Clear asks with item 9's words, then empties the phone's set at once and the server's with the next sync, in as many requests as the server's 5,000 entries a request need; an entry another device added after the phone's last sync stays. A Clear or a restore not yet sent is not lost by Disconnect: it goes up after the next connect as the same fan. *Superseded 2026-12-13 (the person): Not for me hides nothing and the sheets have no Hidden line; it only teaches the lists (design/decisions.md).*
- **AC-14** A removal is sent only for an entry the person restored or cleared on this phone. The set and the record of what the server has seen are kept in one place and are lost together, so a wiped app, a restore or an empty set is never a Clear for the other devices; a set that cannot be read sends nothing. The phone holds 10,000 releases and 10,000 fans, the extension's caps and together the server's; a hide past the cap is refused with item 13's line.
- **AC-15** The set belongs to the fan it was made as. Connected as another fan, the phone sends none of it and merges nothing into it, and says so on the Sync line; nothing of one fan's set reaches another's. Disconnect this device removes the kept list and the card and keeps the set on the phone: the feed still leaves it out, and Clear is still in the feed's sheet.

The server:
- **AC-16** Each album in a fan's nightly list carries its title, artist, art id and lead track id, and a band id, when the archive holds them, and is served without them otherwise. The fields are a closed list: a test fails when the words kept for an album hold any other field, a URL, or a fan's id or name, and when an item marked private or hidden gives any. No title or artist appears in a dataset release, the nightly's log, an exception's text, the server's log or a job report; the night logs how many of each list's albums had their words, as counts. The extension's reading of the same file is unchanged, shown by its schema test passing on a list with the new fields.
- **AC-17** Before this is called done, one night has run with the change and its added run time, its peak memory and the share of each list's albums that could be drawn are written into the impl-spec (006 AC-26).

Safety:
- **AC-18** Every request this spec adds goes to our own server through the sync's existing client: the token, no cookie store, no redirect, and nothing of Bandcamp's (no cookie, crumb or stream address). The Authorization header is never logged. The negatives body is built from its named fields alone, and a test fails when another appears (006 AC-14).
- **AC-19** Words from the server are untrusted: drawn as text only, cut to 200 characters (a reason to 120), with control, direction and zero-width characters removed and line breaks folded. An art id and a track id are positive whole numbers; a cover's address is built by the app from the art id and never taken from an answer. No title, artist or reason is logged on the phone. The kept list and the set are outside backup, as all the app's data is. Titles and artists reach the lock screen, the notification and the car for the playing track, as every track's do today.

## Switched off

**Disconnect this device** (006 AC-19) is the switch for the list: the card and the kept copy go, and nothing more is asked of the server. **Clear** is the switch for Not for me: with the set empty the feed shows everything it holds, as before this spec. With the server down, the kept list still draws and plays, and hides wait as pending changes (BP-7). The app never changes bandcamp.com for anyone; the only Bandcamp write on this screen is a heart the person pressed.

## Specs this amends

Each edit lands with the code, as a task in `tasks.md`; this spec does not touch the other folders.

- **006 AC-31** read: "Titles, artists and playlist names travel only inside a playlist's own body." It gains: "and, for an album in a fan's own nightly list, that album's own catalogue fields (title, artist, art id, lead track id): never a fan's name, never a URL or a stream address, never anything naming whose page a field was read from, and nothing from an item marked private or hidden." (The person's answer 2; the wording is the security review's.) Its "never in a log line, a metric or an error report" half stands.
- **006 Out of scope**, first line, and slice D's "Not on the phone" are closed by this spec.
- **018 Out of scope**, "Recommendations (For you)", is closed.
- **018 item 4**, the feed: the filter sheet gains the Hidden line, and the feed leaves out what is in Not for me.

## Out of scope

- Orders and a range on For you; a Purchasable filter (not chosen); a refresh button (the screen asks when it opens).
- Fan recommendations, hiding a fan from the phone, and drawing the hidden fans.
- A list of what is hidden with a restore on each, and a long-press menu on the row: after the notice is gone, the way back is Clear or the extension (the person's answers 4 and 6).
- Hiding from the feed, search or an artist page (a swipe there). The feed only honours the set.
- Not for me on the extension's feed: there it still hides from the recommendations only, so the two feeds differ (the person's answer 3).
- For you in Android Auto: its four tabs are taken.
- Your scenes on the phone (`GET /scenes`), Like this (020), and which ranker the night served.
- A play's origin for an album opened from a For you row and played from inside the album screen.
- The desktop's lead-track rule (014) on the phone.

## What the reviews changed, and what they did not

Changed:
- **The swipe** is one direction, starts outside the system's edge strip and commits past half the row; the notice names the album and a second swipe replaces it; the result is spoken once (UX).
- **Clear's question** names releases and fans; the Hidden line sits at the end of the Filters section in both sheets; the full-set line points at the sheet (UX).
- **One rule for when a row moves** (item 5), and the Home card's states and its count line under a filter (UX).
- **The words' source is named** and closed: catalogue fields of the album only, a field list with a test, nothing from private or hidden items, no URL, nothing in a dataset release or a log; the night's cost is measured (project lead, security, host page).
- **The lead track is pinned** as the featured track, and a row with no lead track is simply not drawn, in place of a special play path (project lead, host page).
- **New to me reads nothing**: it uses the summary's band ids and the followed list as held. The draft's read on the toggle was up to a hundred calls (host page).
- **The set belongs to a fan**, removals come only from recorded restores and clears, a wiped phone is never a Clear, a pending Clear survives Disconnect, and a request holds 5,000 entries at most (security, project lead).
- **The list fetch** is limited across restarts, capped at 1 MB, checked against the connected fan, and tolerant of new fields (security, host page).
- **AC-3** says "no call to a bandcamp.com endpoint" and names the covers (host page, security).
- Criteria added for the unheard count, the album opening on its lead track, the heard mark and the "Nothing left" state (project lead).

Not changed:
- **The words may come from a collection or wishlist row**, not only from a release's own answer (the project lead asked for catalogue answers only, twice). Measured on the Mac's copy, 2026-11-19: the archive holds a release's own answer for 2,332 albums, 2 of the 200 in the person's list. The four fields are the album's, not the fan's; the security review read this as inside BP-3 with the guards now in AC-16.
- **Undo lives in the notice** and nowhere else (UX asked for a longer-lived Undo and a long-press menu). The person chose the swipe with the notice, and the Hidden line over a list with a restore on each. It is the first thing S2 watches.
- **Play For you stays on the card** (the project lead called it a duplicate of the first row's play): the Feed card has the same button, and the person's answer described the card with it.
- **The list's code is the extension's**, `local@1`, though it reads oddly on a phone: it names the list, and the comparison it feeds is between lists.
- **The shared fixture for the code** stays: it is one value in a fixture this spec extends anyway.

## Risks named

- **The two feeds differ.** A release hidden on the phone leaves the phone's feed and stays in the laptop's. The person chose it.
- **Words on the server.** Album titles and artists, until now only in the operator's archive and in playlists, are written into each listed fan's own list file.
- **An accidental swipe** costs an album on every device once the notice is gone, and the only way back on the phone is Clear.
- **Coverage is not known.** How many of a list's 200 albums the archive's pages can name is measured only at the first night (AC-17). Release answers alone name 2.
