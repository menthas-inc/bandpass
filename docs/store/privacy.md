# Bandpass privacy policy

Last updated 2026-09-09. Applies to Bandpass version 1.2 and later until replaced.

Bandpass is a Chrome extension that adds a player, filters and small controls on top of bandcamp.com for a fan who is logged in there. It is not made by or affiliated with Bandcamp.

## The short version

Nothing Bandpass learns about you leaves your browser. It has no server, no account, no analytics and no remote code. It stores what it needs in Chrome's extension storage on your own device, and Chrome deletes all of it when you remove the extension.

## What Bandpass reads

Bandpass runs only on pages under `bandcamp.com`. On those pages it reads what the page already shows you as a logged-in fan: your feed, your wishlist and collection, the discover page, and a release's track list. To fill in what the page does not show, it calls the same Bandcamp endpoints the page itself calls, from your browser, with your existing Bandcamp session, at a spaced rate. It never asks for your Bandcamp password and never copies your session anywhere.

## What Bandpass stores, on your device only

- **Settings.** The on switch and the background-fetching switch.
- **Your seen record.** Which feed stories you have heard, as ids and times.
- **Your walked feed.** A reduced copy of feed stories, as ids, dates, prices and flags, for filtering and reordering. No names or titles. Thirty days, capped.
- **Buyer lists.** For releases in your feed, the ids of fans who bought them, so the feed can show who did. Thirty days, capped.
- **Release projections.** Track counts, durations and prices for releases you have seen, so they are not fetched twice. Thirty days, capped.
- **Your collection summary.** A six-hour cache of the same summary Bandcamp's page loads on every visit.
- **Your rail selection.** Which filters and order you chose.
- **The player record.** What is queued and playing, with titles, artists, art ids and durations, so the player survives a page change.

Everything is keyed to your Bandcamp fan id so that two fans in one profile do not mix. Stream URLs are fetched fresh for each play and are never stored.

## What Bandpass never does

- Sends any of the above, or anything else, to a server of ours or anyone else's.
- Records what you listen to anywhere except in the local seen record above.
- Adds to your cart, wishlists, follows or buys anything without your press.
- Loads code from the network.
- Sells or shares data. There is no data to sell.

## Bandcamp

Every request Bandpass makes goes to Bandcamp under Bandcamp's own terms and privacy policy, exactly as if you had clicked the page. Bandcamp counts a stream fetch as a play, the way its own player does, and Bandpass honours a release's streaming limit the same way.

## Changes

If a later version adds an optional account or sync, this policy will say what is sent, and the Chrome Web Store listing's data disclosure will be updated before that version is published.

## Contact

Questions and requests go through the Support link on the Bandpass listing in the Chrome Web Store, which reaches the developer directly.
