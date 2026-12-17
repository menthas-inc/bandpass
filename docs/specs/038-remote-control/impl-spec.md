# 038 Remote control, implementation spec

Status: reviewed by the tech lead 2026-12-16, its findings folded in (the end says what was not). The what is in `feature-spec.md`.

## Shape

Each device keeps one held connection to the server while it has a reason to, and posts to it. The server is a switchboard in memory. The remote never loads the player's queue into its own player: it has a
second object with the same face as the player, and the app's screens talk to whichever is on.

Tracks: **Server** (`server/remote.mjs`), **iPhone and Mac** (`ios/`), **Android** (`android/`). No host page, side panel, popup or extension worker.

## Host page dependencies

None. No page, selector, endpoint or page data of Bandcamp is added. Rate: a remote resolves no stream (AC-14); a move costs the device that takes over what a resume there costs today (one release read, one
stream redirect) through its own pacer. The player's calls are those of the press, made there. When Bandcamp changes, this feature has nothing of its own to break.

## Permissions

None added: Android has `INTERNET` and the media foreground service, iOS the `audio` background mode.

## The wire

Both routes take the fan's token as every fan route does. `X-Device: <uuid>` and `X-Device-Name: <kind>` (printable, 40 characters) go with each. The token is in `Authorization` and nowhere else.

### `GET /remote/live`, held

`text/event-stream`, one `data:` line of JSON an event. Node's own `http`; no library. The host ends a held answer at fifteen minutes and one silent for five (Railway's guide, read 2026-12-16), so the server
ends it itself at fourteen and the device reconnects at once; on a failure it waits 1, 2, 4, up to 30 seconds. Each event has `now`, the server's clock.

| Event | To | Holds |
|---|---|---|
| `state` | every device but the player, and the player first on each connection, with `you: true` | `player {name}` or null; when there is one: `v`, `queue?` and its `source` line (only when `v` is new to this connection), `index`, `positionMs`, `ageMs`, `sounding`, `starting`, `durationMs`, `note`, `did`, `quiet?`; with none: `was?`, and `fresh: true` while the server has been up under a minute |
| `press` | the player | `id`, `who` (the name), `press`, its fields |
| `watched` | the player | whether any remote is on |
| `lost` | the device that was the player | `to`: the name of the new one |
| `beat` | all | nothing; every 25 s while the fan has two devices on, else every 4 minutes, so a phone playing alone is not woken for this |

`state` comes first on every connection, so a device knows within one round trip whether it is a remote (AC-5).

### `POST /remote/state`, from the player

`{claim, v, queue?, source?, index, positionMs, sounding, starting, durationMs, note, did?}` or `{end: true}`. `claim: true` is a start by the person on this device: it becomes the player and the one before gets `lost`. Without it, a post
from a device that is not the player is answered `409 {player: name, now}` with the player's state sent whole on its connection, and the device pauses if it is sounding (AC-2). An answer carries the server's `now`: a device drops a state older than its own claim, and an answer older than the `lost` it has had, since the two come on different connections. With no player, a post with `sounding: true` claims: that is a deploy, or a player back in reach. Sent on every change of track, queue, play, pause,
seek, note; and every ten seconds while `watched`. `queue` goes with a new `v`, and with the first post on every connection. `did` is the id of the press it answers, sent at once when a press is taken, before its track has loaded.

### `POST /remote/press`, from a remote

`{id, press, v?, …}`. Answers `200` when the press was written to the player's connection, `409` when there is no player or it has no connection. Nothing is kept to be delivered later.

| `press` | Fields | On the player |
|---|---|---|
| `play` `pause` `next` `previous` `retry` | | the method of that name |
| `albumStep` | `by` ±1 | |
| `seek` | `ms` | |
| `jump` `remove` | `v`, `at` | refused when `v` is not the player's (AC-9) |
| `move` | `v`, `from`, `to` | the same |
| `clear` | `v` | the same |
| `start` | `queue` (a `SavedQueue`) | replaces the queue and plays |
| `album` | `refs`, `source` | `insertAlbum`: after the playing item, as of the player's own queue |
| `add` | `refs`, `next` | `playNext`, or at the end (Play all's next releases) |
| `yield` | | Switch here: pauses and answers with its place and the track's `plays`, `playedS` and `heard`; see Moving it |

A refused press answers with a `state` whose `did` is the id and `no: true`, with the queue as it is.

**Late and twice (AC-8).** The device keeps the smallest (its own steady clock − `now`) seen on this connection; a press whose difference is more than five seconds above that came late and is dropped. The clock is
one that runs through sleep (`ContinuousClock`, `SystemClock.elapsedRealtime`): with one that stops, every press after a sleep would look late. It remembers the last fifty ids. The remote does not retry a press.
No wall clock of a device is read. Without this a press held up on the way to a dozing phone would start music in a pocket minutes later.

**Moving it (AC-11, AC-15).** One `yield` a fan at a time: the server answers a second `409` until the first is over, so of two remotes pressing together one gets the music and the other says it could not. The player
pauses and answers; the remote, which has the queue already, starts at that place and claims before its track has loaded. The player gets `lost` and is done: it writes no listen row, since `playedS` and `heard` went
along and the taker writes the one row for both parts. With no `lost` in five seconds it plays on, if it was playing, and nothing moved. A claim that comes later still wins, by AC-2. Carry on here takes nothing along: the other device writes what it played.

**The place (AC-5).** `ageMs` is how long the server has held the state when it sends it; a remote draws `positionMs + ageMs + time since it came` while `sounding`.

### Is the player there

A player that **sounds** and is watched is quiet when its last post is fifteen seconds old. A **paused** one is let sleep. Either is quiet when its connection has been gone fifteen seconds with no post since, or when a press was not taken in
five. The server says `state` with `quiet: true` and takes it back when a post comes. It ends the role (`player: null`, `was: name`) when the player has been paused ten minutes, posts `end`, or has been quiet for a minute. A player that comes back after that and still sounds claims again by its next
post if no one else has.

## Data and sync

- **Server**: nothing on disk, no schema. One record a fan: the player, its last state and queue, the connections. Gone with the role, and on a deploy: the devices reconnect, and the player posts its state
  with its queue on every new connection. A remote that reads `player: null` with `fresh` keeps what it shows for fifteen seconds; without `fresh`, the role is over.
- **Device**: two keys in each app's settings: `devices` (the switch, default on) and `deviceId` (a random UUID, made once; not a secret, it opens nothing). The remote's copy of the queue is in memory.
- **Conflicts**: one player by the server's order of claims; queue edits by `v`.
- **Server away** (BP-7): the app is as today. A remote that loses its own connection for fifteen seconds says "isn't answering", as it cannot tell which side it is.
- **Never sent**: a stream address, a cookie, a crumb, hearts, playlists, what is on screen.

## Server

`server/remote.mjs`, a class with `live`, `state`, `press`, `beat(now)`; the clock and the writers are passed in, so every timed rule is tested without waiting. `main.mjs` gets the three routes; `live` answers
through a new `Held` beside `Raw`: the one answer the handler neither ends nor hangs up on, its log line written when it closes.

- The route table's `auth: "fan"` as it is. These routes carry `own: true`: they skip the sixty writes a minute the syncs share. Their own: 240 state posts and 120 presses a fan a minute, then `429`.
- Connections: 6 a fan (the oldest goes, never the player), 200 in all (then `503`). A second connection of one device takes the first's place.
- Body: 2 MB for `state` and `press`; 5,000 tracks, the playlists' own limit. Text 300 characters. A queue past the limit is sent as the playing track and the 4,999 after it.
  `shortcut: what was before the playing track is not moved past 5,000; page the queue if anyone has one.`
- `refs` are rebuilt field by field from `TrackRef`'s list: integers in range, `type` `a` or `t`, words cut and typed. An unknown field is dropped, a wrong one refuses the post.
- Every open connection's token is looked up again every 30 seconds, on a timer of its own (a replaced token is written by `admin.mjs`, another process); one that no longer opens the fan closes it (AC-30).
- Log: `GET /remote/live 200 <ms> fan= devices=`, `POST /remote/press 200 fan= press=start rows=`, `POST /remote/state 200 fan= rows=` and only when a queue came; a state post without one is not logged.

## iPhone and Mac

- `BPSync/RemoteWire.swift`: the events and bodies, parsed as `Wire` does; `HttpServer.live(token:device:)` reads `URLSession.bytes(for:).lines` as an `AsyncStream`, with the same no-redirect, no-cookie session and a
  request timeout over the longest beat.
- `BPPlay/Controls.swift`: `protocol PlayerControls` with what the screens read (`index`, `source`, `wantsToPlay`, `playing`, `starting`, `note`, `progress`, `queue`, `current`) and press (`play(_:source:start:)`, `insertAlbum`,
  `add`, `remove`, `move`, `clear`, `jump`, `seek`, `play`, `pause`, `next`, `previous`, `albumStep`, `retry`). `Player` has all but `clear`, which moves there from the queue page.
- `BPPlay/RemotePlayer.swift`: `@Observable`, conforms; state from events, presses to the wire, the five-second wait and its ring.
- `BPPlay/RemoteLink.swift`: the connection, the role (`none`, `player`, `remote(name)`, `quiet(name, why)`), the player's posts from `Player.onChange`, the presses done on `Player`, `takeHere()`.
- `App/Playing.swift`: `player` stays the device's own, for the lock screen, the car, Siri and the audio session. New `out: any PlayerControls` is the remote's when there is one, else `player`; every press and every screen reads
  `out`: the starts, and `ref`, `state`, `sounding`, `isStarting`, `settle()` and `onAir` with them. `out` stays the remote's while the role is `quiet`, so the strip and its offer do not go when the device has no queue of its
  own (`RootView` hides the mini player on no `ref`). A row's ring is `Playing.starting`, as today, cleared by `out`'s change or the five seconds.
- The lock screen's play and toggle, and the car's bare play, call `takeHere()` while remote (AC-12). `NowPlayingCenter` goes on drawing the device's own player.
- When it connects: the app in front, or this device the player (the audio session keeps the app alive while it sounds). Off, guest, no token: never.
- `Player.start(_: SavedQueue, moved:)`: the queue at its place, then, after `begin()` has cleared them, `playedS` and `heardFor` from what came along.
- What sounds here is drawn as this device's own at once, whatever the server says later. A start is a claim for ten seconds, tried again every two until the server has it; after that another device's start may be the later
  one (AC-2). A state that crosses the claim is dropped. `Playing.shown` is what the screens draw and what the controls and queue edits press; `Playing.out` is where a start goes. They differ only while `quiet`: the controls
  then do nothing but Play, and a start is this device's own (AC-17).
- The connection follows the role as well as the screen: a start in the car with the app behind makes this device the player, the app connects on that, and the claim goes out with the first answer.
- A press is sent only while it is still waited for, and its post is given up after four seconds. A paused player claims again after a deploy. A player already silent when a device opens is offered to it by nothing (AC-18).
- The server cuts words at 300 and refuses nothing for their length; a stream that ends within ten seconds is opened again after 1, 2, 4 up to 30. A post that is answered ends that wait when the last try got nothing (the live run: up to 30 seconds with music on both, or a strip with no track).
- Switch here leaves paused music paused; Play on the lock screen, the car or a headset plays it (AC-12).
- A device that goes to the background as a remote closes its connection and forgets what it showed, the offer of `quiet` with it.
- "Paused from Mac" (AC-13) is the app's own snack line, said by the link; `Player.note` stays the player's.

## Android

- `sync/RemoteWire.kt`; `HttpServer.live` on `HttpURLConnection`, its lines on `Dispatchers.IO` as a `Flow`.
- `play/Controls.kt`: the same face as iOS's `PlayerControls`, named presses and what the screens read, with two behind it: `SessionControls` over the `MediaController` (the calls `MainActivity` makes today, moved) and
  `RemoteControls` over the wire. `MainActivity` holds a `Controls`. Media3's `SimpleBasePlayer` was planned and dropped: a start is four calls there and Clear is two removes, which a remote would have to guess back into one press.
- `play/RemoteLink.kt`, one a process: the connection, the role as a `StateFlow`, `takeHere()`. `PlaybackService` gives it the real player's changes and does its presses; the link is held by the service while this phone
  is the player and by the activity while it is in front.
- The session's player is never swapped, so the notification, the lock screen and Auto stay the phone's own. It is wrapped once (`SessionPlayer`): a play from a controller that is not our own app, while remote, calls `takeHere()` and goes no further, and a pause does nothing. (Not `onPlayerCommandRequest`, which is told play and pause as one command.) A list picked in the car claims before it is set. The service's own play after a wait (the network, a pause of calls) does nothing while the music is elsewhere, and is no claim.
  A press of play with no queue here (`onPlaybackResumption`) does the same. With the app closed there is no remote, and both are as today.
- The moved track's seconds and heard mark are set in the service, after the transition has cleared them (`onMediaItemTransition`). The server still takes a `plays` number with a move and no app sends one since 2026-12-17; take it out with the next change there.
- Media3 keeps a paused service in the foreground about ten minutes, so a paused Pixel can mostly be reached as long as it has the role. The rule itself is the server's clock.
- `playerRoom()` grows by the strip's height through a composition local beside `LocalPlayerShown` (AC-21).

## The strip

One component a platform, `RemoteStrip(name, state, busy, onPress)`: in the mini player's card above its row, in the player under the top bar. Tide's tokens only; 48 high at least. Two fills are drawn before it is
built in: `accent` with `onAccent` words, as the person's answer reads, and `accentTint` with the name in `accent`, as the UX review has it (rose is also what marks a press). The person picks from two pictures on the real
mini player. iOS's toast inset (`RootView`, the literal 176) becomes the measured height. On an iPhone nothing moves while there is no player elsewhere: the before and after pictures of 035's T18 are the proof.

## When it fails

| What | The person sees |
|---|---|
| Server away at open | The app as today |
| The remote's connection drops | Nothing for fifteen seconds, then "isn't answering" and Carry on here |
| The player's connection drops | It plays on. Its remote: the same |
| A press is lost | "Pixel 9 didn't take that. Nothing changed." |
| The player cannot play the track | Its own line, on both |
| Both sounded out of reach | The later start the server heard of plays; the other pauses and says so |
| iPhone paused in the background | iOS suspends it in seconds. "Paused on iPhone" until a press is not taken or its connection goes, then Carry on here |
| Two remotes press Switch here at once | One gets the music; the other says it could not move it, and is the new player's remote |
| A deploy | Reconnect within seconds; a remote keeps what it shows |
| An older app | Never connects, so it is neither; it plays its own music beside the player |

## Reuse and skips

| Piece | Rung |
|---|---|
| The queue on the wire | In the codebase: `SavedQueue` and `TrackRef`, the same JSON on both phones |
| Held connection | Platform: Node `http`, `URLSession.bytes`, `HttpURLConnection` |
| Token, limits, log, body reading | In the codebase: `server/main.mjs` |
| `remote.mjs`, `RemoteLink`, the remote's and the session's `Controls`, `RemoteStrip` | New: nothing relays between devices today |

Left out: WebSockets (Node has no server for them, so a dependency), push notices to wake a phone, a store for the state, a list of devices, retries of a press, queue differences instead of the whole queue.

## Constitution

SEC-1, SEC-2, BP-3, BP-6, BP-7, DATA-1, DEV-1, QUAL-1 and QUAL-3 apply and are met where the sections above say. BP-1, BP-4, BP-5 and BP-8 concern the extension and the host page, which this does not touch. No open item of
`docs/tech/decisions.md` is depended on; the held connection is a new technical decision and gets its entry there.

## The tech lead's review (2026-12-16), what was not taken

- *Delete the late-press rule.* Its clock was wrong and is fixed; the server's fifteen seconds would let a press through far later than AC-8's five.
- *Pause the player only once the claim is seen.* The two would sound together for a moment, against AC-15. It pauses first and plays on if nobody claims.
