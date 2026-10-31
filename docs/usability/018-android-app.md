# 018 Bandpass for Android: usability scenarios

Run on the person's Pixel 9 with the release build installed through adb, driven by the lead with `adb shell input`, screenshots (`adb exec-out screencap -p`) and logcat; the car on Android Auto's Desktop Head Unit. The app has no host page to switch off. The two scenarios BP-1 asks for are read for an app: one checks that Bandcamp itself is untouched (S3), and one runs Bandcamp's own control beside ours: a heart made on bandcamp.com shows in the app (S2).

## S1 · Morning feed, screen off

**Person:** a fan who follows ~90 artists and opens the feed daily, now on their phone on the way out.
**Starts at:** the app closed for at least an hour, the phone locked.
**Wants to:** see what is new since yesterday and play it without looking at the phone.
**Done when:** the feed shows new items with an age under the hour on open, a press on Play the feed plays, and it keeps playing locked, with previous · next and the heart working from the lock screen.
**Watch for:** whether the age line reads as "fresh"; the time from the press to sound (the ring); whether the heart on the lock screen is understood as the track's; the gap line if any.
**Must not:** make a Bandcamp call outside the pacer (logcat counts); show a title or artist in logcat.

## S2 · Heart here, see it there

**Person:** the same fan, flipping between the laptop and the phone.
**Starts at:** an album in the app's feed, not wishlisted; bandcamp.com open on the laptop.
**Wants to:** wishlist one track from the album on the phone, then the album itself on bandcamp.com.
**Done when:** the track shows on bandcamp.com's wishlist, and after the next Wishlist open in the app, the album does too. The album heart and the track heart are separate everywhere.
**Watch for:** the pending half-strength state; whether the person expects the album heart to cover the tracks; how long the app takes to show the desktop's heart.
**Must not:** heart anything the person did not press; touch the cart.

## S3 · Bandcamp says slow down

**Person:** the same fan, after a long range walk.
**Starts at:** the admin screen, with a 429 forced through the pacer's test hook in a debug build.
**Wants to:** understand why nothing refreshes, and get going again.
**Done when:** every list shows "Paused by Bandcamp's limit until …" with its last data, playback of what is loaded continues, and Reset in the admin screen clears it. Afterwards bandcamp.com in Chrome and Bandcamp's own app work as before.
**Watch for:** whether "paused" reads as broken; whether Reset is found from Home.
**Must not:** retry in a loop (logcat); lose the feed.

## S4 · Dig one artist (slice B)

**Person:** the same fan, after a story caught their eye.
**Starts at:** a feed row.
**Wants to:** open the artist, sort their releases by the fans they follow, and find one they have not heard.
**Done when:** the artist page sorts with the progress line, Unheard only narrows it, and a release plays from the grid. Search for the label by name, open it, and its artists row leads back to the artist.
**Watch for:** wait time on the slow order; whether "Reading k of n" and Stop are found; the 48 dp targets in the feed row.
**Must not:** read anything for a slow order before it is chosen.

## S5 · The car (slice C)

**Person:** the same fan, driving.
**Starts at:** the Desktop Head Unit connected, nothing playing.
**Wants to:** play their road-trip playlist, then add a track they like to playlist 2 without touching the phone.
**Done when:** Playlists opens first, the playlist plays, and the playlist 2 action adds the track (the phone shows it in that playlist); voice search "play Four Tet" plays a match.
**Watch for:** how many custom actions the head unit shows and which drop; whether the numbered icons are told apart with no labels.
**Must not:** offer anything the car cannot do while driving; show a login screen in the car (it says "Log in on your phone").
