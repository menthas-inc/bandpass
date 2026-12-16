# 037 Radio without a login, and quieter colours, feature spec

Status: approved 2026-12-16 from the private canvas "Bandpass: mellow colour and radio without a login"
(https://claude.ai/artifact/WivsjNDKjC3bB4WXd3ki38). `tasks.md` says what is live. Builds on 018 (Android), 035 (iPhone), 034 (Radio).

## Why

The person, 2026-12-16: the apps' contrast is too high and the radio icons pop out too much: "a bit more minimal/cool/mellow". And Radio works now, so someone who has not logged in to Bandcamp
should be able to listen to it.

## What

### The colours (both apps)

Text, sheets, cards and the mini player lose their blue and some of their contrast (values in `design/android/tide/tokens.json`). Radio covers are
near graphite, the kind told by the icon. The moving background keeps the playing cover's hue at under half the colour.

The accent, the listened mark and the logo stay as they are. A new accent was looked at the same day (eleven violets, "Ultraviolet" picked: `#691DEF` filled,
`#9E8DFF` lines, `#7D52FE` logo) and put aside by the person: "let me sit with the orange a bit more".

### Radio without a login (both apps)

Someone logged out, on a first open or later by choice, has **the guest app**: Radio and the player, nothing else.

- **Radio**: the mark and "Bandpass" at the top left; **Log in**, an icon and the words in a pill, at the top right where Settings is in the full
  app. Then the title, the search, Discover something new (three, with the shuffle), Dance and Listening. No Your radios, no Your usual, no tab bar (iPhone), no Home (Android).
- **A kind**, without the Yours chip and section. **A radio**: its head, Play this radio, the Order control, rows with the cover, title, artist, supporters and Play.
- **The player**: the scrubber, transport, Queue and Share. No heart, no playlists, no ••• menu. The mini player has no heart.

## Rules

- AC-1 A first open with no login draws Radio at once. No welcome page, and the login page is not opened by itself.
- AC-2 A guest can open any radio, play it and move through it, with the phone locked too. Streams are Bandcamp's own, asked for by the phone with no account, under the app's existing pacing.
- AC-3 Nothing a guest cannot do is drawn: hearts, the listened mark, Mark as heard, history, playlists, the feed, the collection, search of Bandcamp, More like this, Doesn't belong, Unheard only, New to me, Settings. A link shared to the app from Bandcamp says to log in first.
- AC-4 A guest's plays are written nowhere: no heard mark, no listen row, no play count, nothing queued for a later sync. The one thing kept is the per-track counter behind Bandcamp's free-play limit, which stays on the phone. So the first login starts with nothing heard.
- AC-5 Log in opens Bandcamp's own login page. Back closes it and the radio keeps playing. A finished login opens the full app and the radio keeps playing.
- AC-6 A login that lapsed shows "Log in to Bandcamp again" with Log in and, under it, **Listen to radios**, which opens the guest app. What the fan has on the phone is kept and not shown.
- AC-7 Radio works with no Bandpass server token, for a guest and for someone logged in without one. Someone logged in and not connected has Radio without Your radios; everything else the server gives stays behind the token.
- AC-8 The server answers the list of radios and one radio's albums to anyone, at `GET /open/scenes/names` and `POST /open/scenes/radio`: the same bodies as the fan routes, which do not change, and a radio only when the list names it. It answers nothing else without a token.
- AC-9 The open routes are metered by address: 60 asks a minute an address, 600 a minute for everyone, then `429`. The log line has the counts and never the address.
- AC-10 With no connection, Radio draws from the copy kept on the phone; with none kept it says it could not load the radios, or that there is no connection, with Retry.
- AC-11 A radio's albums start on the track their own setting gives: the featured track (036's default) for a guest, who has no Settings and asks for no picks.

## Not in it

Guest history or hearts kept for later; a guest mode in the extension; a public list of anything but radios; picks for a guest.
