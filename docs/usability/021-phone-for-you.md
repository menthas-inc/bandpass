# 021 For you and Not for me on the phone: usability scenarios

Run on the person's Pixel 9 with the release build installed through adb, connected to the server with the person's token, driven by the lead with `adb shell input`, screenshots (`adb exec-out screencap -p`) and logcat, as 018's scenarios are. The laptop runs the development build of the extension, connected with the same token. The app has no host page to switch off; the two scenarios BP-1 asks for are read for an app: S4 runs with the feature off (disconnected), and S2 runs the neighbouring control, the extension's own Not for me, beside the phone's.

## S1 · What did the server find for me

**Person:** a fan who follows ~90 artists, has the feed habit on the phone, and has never seen the server's list anywhere but the laptop's rail.
**Starts at:** Home, the app just opened, a list built last night on the server.
**Wants to:** see what was recommended and hear the first few without looking at the phone again.
**Done when:** the For you card is found without a hint, the screen shows rows with titles, covers and a reason, Play For you (or a row's play) starts sound, and the next album follows on its own with the phone locked.
**Watch for:** whether the card reads as different from the Feed card; whether the reason line is understood; the time from the press to sound; whether a list with no note is read as "fresh"; the unheard count.
**Must not:** make a Bandcamp call before a press (logcat counts from opening the screen to the first press must be zero); show a title, artist or reason in logcat.

## S2 · Not this one, here or there

**Person:** the same fan, flipping between the phone and the laptop.
**Starts at:** the For you screen on the phone; the laptop's feed open on the Recommendations tab, What on Local, showing the same list.
**Wants to:** get rid of two albums on the phone, change their mind about one, then hide a third on the laptop.
**Done when:** both swiped rows leave at once with a notice naming the album and Undo; Undo brings the second back where it was; after the extension's next sync (a bandcamp.com page load) the first is gone from the laptop's list; after the phone's next sync (the app brought to the front) the laptop's hide is gone from the phone's list and from the phone's feed, if it was there.
**Watch for:** the first thing tried to dismiss a row (swipe, long press, looking for a button), and in which direction; a drag from the screen's edge (it must go back and hide nothing); a swipe begun on the heart, the play or the heard mark; a swipe that scrolls instead; two quick swipes and which album Undo restores; whether Undo is seen in time, and what the person does once it is gone; whether the person expects the feed to change too; the Hidden line's count after each step; TalkBack's reading of the row and its Not for me action; the row leaving with animations off.
**Must not:** hide anything the person did not swipe; remove a hidden album from search, the artist page, a playlist or the running queue; touch the extension's own Not for me control or its Undo.

## S3 · Only what I have not met

**Person:** the same fan with a long list, most of it bands they already buy from.
**Starts at:** the For you screen, no filters on.
**Wants to:** see only new bands' unheard albums, then start over.
**Done when:** New to me and Unheard only are found in the sheet and switched on, the chips and the result line follow, a combination that keeps nothing offers Clear filters, and the choice is still there after the app is force-stopped and opened again.
**Watch for:** whether "New to me" and "New releases only" are told apart; whether the counts on the switches are trusted; the playing row staying under Unheard only; the Home card's count line once a filter is on, and what Play For you then plays.
**Must not:** make a Bandcamp call for any of the three filters; change the feed's own filters.

## S4 · Off, and offline

**Person:** the same fan on the underground, then at home deciding to disconnect.
**Starts at:** the For you screen with last night's list, then airplane mode; later, the admin screen's Sync section.
**Wants to:** keep browsing and hiding with no network, then disconnect the phone and find the app as it was before.
**Done when:** offline, the kept list draws with its note, a swipe still hides and survives a restart, and the Sync line counts what waits; back online it goes up by itself. After Disconnect this device the For you card is gone from Home, the feed still leaves out what was hidden, and Hidden · Clear in the feed's sheet brings everything back.
**Watch for:** the wording of the note with the server away; whether a pending hide reads as an error; whether Clear's question makes "every device" and "fans" understood; whether the Hidden line is found in the feed's sheet; what they expect Disconnect to do to the hidden set.
**Must not:** send anything to the server after Disconnect (logcat); lose the queue, the playlists or the heard marks; clear the set on the laptop unless Clear was pressed and confirmed.
