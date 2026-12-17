# 038 Remote control: one device plays, the others control it, feature spec

Status: reviewed 2026-12-16 (project lead, UX, host page, security), the person's answers from two rounds folded in. Builds on 006 (the server, a fan's token), 018 (Android), 035 (iPhone, and the same
app in a window on a Mac).

## Why

The person, 2026-12-16, with Bandpass now on the Pixel and the Mac: "what I want is to be able to control the app from different devices": know which device is playing, control it from the others with the
sound staying where it is, and have the app say clearly that it is a remote control now.

## Words

- **The player**: the one device of a fan that the music is on, sounding or paused.
- **A remote**: any other device of that fan with the app open while there is a player.
- **The strip**: a labelled band in the accent colour on top of the mini player and on the full player.

"Device" is one of the two phone apps, the Mac's window included. The extension is neither a player nor a remote here: what plays on bandcamp.com is outside all of this, as today.

## What

The Pixel is playing. The person opens Bandpass on the Mac, and it is the Pixel's remote with nothing to press: the player at the bottom shows the Pixel's track, place and queue, under a strip that says
**Playing on Pixel 9** with a **Switch here** button. Every press in the app that would play or change something does it on the Pixel: pause, the scrubber, the queue, another album, another radio.

**Switch here** moves the music to the Mac: the same track from the same place, with the queue, the list or radio it came from, and what is next. The Pixel stops and, with its app open, is now the remote.

When the player goes quiet while this device is its remote (out of reach, or ten minutes on pause), the strip says where the music was and offers **Carry on here**. Nothing starts until that or something
else is pressed. A device opened after that is no remote: it shows its own player.

## Rules

### Who plays

- AC-1 A fan has one player at most. A device becomes it when the person starts sound on it: with no player there, by Switch here or Carry on here, or by AC-12's controls.
- AC-2 The server decides by its own clock: the last start it heard of is the player. A device that comes back in reach and finds a later start elsewhere pauses and says "Paused · now playing on Mac".
- AC-3 The role ends when the player has been paused ten minutes, closes, or cannot be reached, whichever is first. From then on a press on any device plays on that device. (A Mac left paused at home never
  takes the music from the phone in the street.)
- AC-4 A device is named by its kind as the system gives it: "Pixel 9", "iPhone", "Mac".

### The remote

- AC-5 With both devices online, opening the app on another device shows the player's track, source, place, queue and whether it sounds within two seconds, and a change on the player shows within two seconds.
  The place moves on by itself between changes. Until the first answer nothing new is drawn; a play pressed in those two seconds at most shows its ring and then goes where it belongs.
- AC-6 These act on the player and sound nowhere else: play, pause, previous, next, to the previous and next album, the scrubber (once, on release), Retry, and the queue's press, move, remove and Clear.
- AC-7 So does every start in the app: a row, an album, a track inside an album, Play all, For you, a playlist, a Like this list, a radio, Discover's shuffle, and Add to queue. The track starts on the player
  as it would have here: the same place in the same list, the same starting track (036), the same origin in the record of plays.
- AC-8 A press shows at once that it was taken. If the player has not taken it within five seconds the remote says "Pixel 9 didn't take that. Nothing changed." and shows what it showed before. A press is done
  once at most, and never after those five seconds. A track that then takes long to load shows the player's own line ("Slow connection. Loading…").
- AC-9 A change to the queue names the queue it was made on. When the player's has changed since, nothing is done and the remote shows the new one with "The queue changed on Pixel 9. Try again."
- AC-10 What is about the track and not the sound stays this device's own and works as today for the track shown: the heart, playlists, Share, the artist and the album, More like this, Doesn't belong.
- AC-11 A play is written once, by the device it sounded on: the heard mark and the play. Moving a track mid-way is not a second play of it: the seconds it had and its heard mark go
  along. (The free-play count it used to carry is gone, 2026-12-17: no client counts plays any more.) A radio's start is counted once, on the device it was pressed on.
- AC-12 The lock screen, the notification, headphones, the car and Siri belong to the device they are on. On a remote they show nothing of the player. Play pressed there is Switch here: the music shown goes on
  from that device. A list picked in the car or asked of Siri plays that list there. With the app closed they do what they do today.
- AC-13 The player says what a remote did, once a press, when its own screen is on: "Paused from Mac", "Playing from Mac".
- AC-14 A remote asks Bandcamp for no stream and loads nothing ahead. What a press reads before it can start (an album's tracks) it reads as today, under the same pacing.

### Moving it

- AC-15 Switch here plays the same track on this device from within two seconds of the place where the other stopped, with the same queue in the same order, the same source line, radio and origins. The other
  stops first: the two never sound together. Paused music moves and stays paused. The button shows a ring until it is done; when the player does not give the music up within five seconds it stays where it is
  and the app says "Couldn't move the music here. It's still on Pixel 9."
- AC-16 If this device cannot get the track, what happens is what happens today when a track does not load here; the queue is here and nothing of it is lost.
- AC-17 When a player that was sounding has not been heard from for fifteen seconds, or a paused one does not take a press, the strip says "Pixel 9 isn't answering" with Carry on here. A pause alone never
  says so. After ten minutes' pause, or when it closed, it says "Was playing on Pixel 9". Carry on
  here, or Play, plays that queue on this device from the last place known. Previous, next and the scrubber are off meanwhile. Nothing plays by itself. Pressing anything else plays that here instead.
- AC-18 That offer is made only by a device that was the remote when the player went quiet. It goes when something plays, when the player answers again, or when the app leaves the front.
- AC-19 A device's own last queue is never overwritten by what it shows as a remote, and is back when it is one no longer, unless the music moved here.

### Marking it

- AC-20 While a device is a remote the strip is on the mini player on every page and on the full player, with the player's name and whether it is playing, paused or not answering, in words. The queue's source
  line says "on Pixel 9". The accent colour is never the only sign.
- AC-21 No page's last row, no snack line and no button is covered by the taller mini player.
- AC-22 A screen reader reads the strip before the track, hears on the play control which device it acts on, and is told when the device becomes a remote, stops being one, or the player stops answering, and
  of nothing else. Both buttons are 48 high at least. At the largest text in the narrowest phone the device's name is cut first and the button goes under the words.
- AC-23 With no player elsewhere nothing of this is drawn, and the apps look and press as they do today.

### Off, and without

- AC-24 Settings has one switch, "Use with my other devices", on for a device connected to the server. Off, the device neither controls nor can be controlled, sends nothing for this, and behaves as today.
  Turned off on the player it is the player closing (AC-17); on a remote, its own queue is back (AC-19).
- AC-25 A guest, a logged-out fan and a device with no server token have none of this, and nothing is sent.
- AC-26 With the server out of reach every device plays its own music as today. A player whose connection goes keeps playing; nothing waits for the server but AC-5's two seconds.

### What the server sees

- AC-27 Only a fan's own devices see or control each other: the fan is taken from the token, the device from its connection. A device is known by a random id it made itself.
- AC-28 What passes is a closed list of presses and the queue's known fields (ids, and the words the player draws: title, artist, album, radio). The server builds it anew from those fields and refuses the rest;
  the device that gets it checks it again. No stream address, cookie or anything of the Bandcamp login is ever in it.
- AC-29 The server keeps this in memory only, only while the fan has a player, and writes none of it to disk. A log line has the route, counts, a kind and an outcome: no title, no device name, no id of what
  is played.
- AC-30 Open connections and presses have limits of their own, a fan and in all, apart from the syncs'. A replaced token or a removed fan loses its open connections within a minute.

## Switched off

AC-24's switch. Off on every device is the app as it was. On is a change worth knowing: a connected device that plays tells the server what it plays, as it plays.

## Not in it

The extension as a player or a remote (the next step, if wanted). Volume from a remote. Choosing among three or more devices from a list: the music moves by going to the device and pressing Switch here. The
same music on two devices together. Another person's devices. Waking a phone whose app the system has put to sleep. Telling two devices of one kind apart.

## The person's answers (2026-12-16)

Devices: Mac, iPhone and Pixel first. Joining: by itself, with Switch here moving the place and the whole context. Marking: the labelled strip, and everything in the app acts on the player. A sleeping player:
offer to carry on here. Car, headset and lock screen: the device they are on. Opened hours later: the device's own player, no offer. Volume: not in the first version.

## The reviews (2026-12-16), what was not taken

- *Ship without "every start" (project lead).* The person asked for it in so many words. The build is in slices; the feature is switched on once, whole.
- *Drop the ten-minute rule (project lead).* A Mac never sleeps its app as a phone does, so it would hold the role for days. Kept beside "cannot be reached".
- *A headset press does nothing on a remote (UX).* Against the person's answer. It goes on with the music shown instead, so what sounds is what the screen says.
- *"Checking your other devices" at every open (UX).* It would change every open for a thing that is usually not there. A press waits instead (AC-5).
- *A list of connected devices and a new token from the app (security).* Worth having, and not this feature. A stolen token already reads the fan's lists and plays; it now also sees and stops the music.
- *Refuse any text with "://" (security).* A title may hold it. No field that could carry an address is passed at all (AC-28).
- *One free-play count a fan (host page).* Moot since 2026-12-17: no device counts free plays.

## The gate (2026-12-16, principles read fresh)

| Principle | | Evidence |
|---|---|---|
| DEV-1 | ok | Numbering, volume, a device list and the extension are left out |
| QUAL-1, QUAL-3 | ok | Every AC has its test named in `tasks.md`, written first |
| QUAL-4 | ok | `docs/usability/038-remote-control.md`; a live pass with two devices closes it |
| SEC-1 | ok | AC-28: rebuilt from known fields on the server, checked again on the device, drawn as text |
| SEC-2 | ok | AC-27: the fan from the token; no fan or target is read from a body |
| BP-1 | ok | No page of Bandcamp is touched. The switch is AC-24; a failure of the server leaves each app as today (AC-26) |
| BP-3 | ok | AC-28. The queue's ids and words may reach the server since the amendment of 2026-12-06 |
| BP-4, BP-5 | n/a | No selector, no new Bandcamp call, no permission |
| BP-6 | ok | AC-29 |
| BP-7 | ok | AC-19, AC-26: the device's own queue and play never wait for the server |
| BP-9 | ok | The strip is drawn in Tide's tokens, with an entry in `design/decisions.md` |
| Background work | ok | No Bandcamp call without a press (AC-14) |

GATE: PASS
