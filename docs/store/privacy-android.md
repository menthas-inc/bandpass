# Bandpass for Android privacy policy

Draft, 2026-12-14. Publish it somewhere public and stable (a second gist beside the extension's), then give that URL to Play Console's Privacy policy task. The extension's policy (`privacy.md`) says "no server" and does not fit the phone app.

Bandpass is an Android app that plays and organises music from bandcamp.com for a fan who logs in to Bandcamp inside the app. It is not made by or affiliated with Bandcamp.

## The short version

Your Bandcamp login stays on your phone. With sync off, nothing Bandpass learns about you leaves your phone. With sync on (you paste a sync token the developer gave you under Settings, Sync), Bandpass sends your listening record, your playlists and your wishlist and cart presses to the Bandpass server so that your phone and your browser share them and so that the server can make your recommendations. No ads, no analytics, no data sold or shared.

## Logging in

You log in on Bandcamp's own login page, shown inside the app. Bandpass never sees or keeps your password. The session stays in the app's web view on your phone: it is not backed up, not copied to another device, and never sent to the Bandpass server.

## What stays on your phone

Settings, the player's queue, your playlists, which releases and tracks you have heard, a log of your plays, the items you marked "Not for me", and caches of public Bandcamp release details. Uninstalling the app deletes all of it.

## What the app sends to Bandcamp

The same requests Bandcamp's own site and app make for you, with your own session: your feed, collection and wishlist, release details, streams, and your wishlist and cart presses. That goes to Bandcamp under Bandcamp's terms and privacy policy.

## What the app sends to the Bandpass server, with sync on only

- Your Bandcamp fan id, so that your records are kept apart from other people's.
- Your heard record: which releases and tracks you played, as ids and times.
- Your plays: for each, the item's id, when, how many seconds, whether it ended or was skipped, and which list it was started from.
- Your playlists: their names, and the tracks in them with title, artist and album.
- Your wishlist and cart presses, as the item's id and a time.
- The items you marked "Not for me".
- For recommendations: the ids of the releases you ask about ("More like this", "Your taste") and, for a release, the ids of fans who bought it.

All of it goes over HTTPS. The server keeps it to sync your devices and to compute your recommendations each night; it is used for nothing else and shown to no one else. The server and the nightly jobs run on hosting providers that process it on the developer's behalf only.

## Deleting your data

Press "Disconnect this device" under Settings, Sync, to stop sending. To have what the server holds about you deleted, write to the contact below; it is deleted within 30 days.

## Children

Bandpass is not meant for children under 18.

## Contact

[you: a contact email or page]
