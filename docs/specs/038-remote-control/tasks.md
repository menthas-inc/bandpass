# 038 · tasks

Each starts with the test named, seen red first (QUAL-3). Nothing is switched on for the person until D3: until then the link is off in every build but a debug one. A and B need no device.

## A · Server

- [x] **A1** `remote.mjs`: the role and the state, with the clock passed in (AC-1, AC-2, AC-3). First test (`remote.test.mjs`): the second claim takes the role and the first device gets `lost`; a pause of ten minutes ends it, one
  of nine does not.
- [x] **A2** `GET /remote/live`, held: `state` first, the beats, its own end at fourteen minutes, the limits (AC-5, AC-30). First test: two devices of one fan and one of another on a real socket; a post reaches the second device and never
  the other fan's; the seventh connection closes the first; a replaced token's connection is closed at the next beat.
- [x] **A3** `POST /remote/press`: the closed list, the fields rebuilt, refused whole when wrong (AC-27, AC-28). First test: a ref with a `url` arrives without it, an unknown press is `400`, a press with no player `409`, and none is
  kept for later.
- [x] **A4** Quiet and over: fifteen seconds, a minute, `end`, back again (AC-17, AC-18). First test: each step on the passed-in clock; a paused player with its connection open is never quiet by time alone. Two `yield`s at once: the second is `409`.
- [x] **A5** Limits apart from the syncs', and the log (AC-29, AC-30). First test: sixty presses leave the syncs' sixty whole; no log line holds a title, a name or a track id put in by the test.

## B · iPhone and Mac

- [x] **B1** `PlayerControls`, with `clear` in `Player`; `Playing.out` in place of `player` in every press and screen. No behaviour changes. First test: `clear` keeps the playing track; then 035's before and after pictures, equal (AC-23).
- [x] **B2** `RemoteWire` and `HttpServer.live`. First test: one real event captured from A2 reads whole; a cut line, a wrong type and an unknown press are nothing.
- [x] **B3** `RemoteLink` as the player: posts on each change, presses done on `Player`, late and repeated ones dropped, `lost` pauses (AC-2, AC-6 to AC-9, AC-11, AC-13). First test: a press six seconds late does nothing, one after a long sleep is
  done, the same id twice is done once, `remove` on an old `v` answers `no`, a `yield` nobody claims plays on.
- [x] **B4** `RemotePlayer` and the role as a remote: every start goes out, the five-second wait, no stream resolved (AC-5, AC-7, AC-8, AC-10, AC-14, AC-19). First test: with a remote on, each start in `Playing` sends one press and the
  resolver is asked nothing.
- [x] **B5** `takeHere()`: Switch here, Carry on here, the lock screen, the car and Siri (AC-12, AC-15 to AC-18). First test: the taken queue starts at its place, not before the other's answer, with one play
  counted and one listen row between the two devices.
- [x] **B6** The strip, its words for VoiceOver, the taller mini player, the settings switch (AC-20 to AC-25). First: the two fills as pictures on the real mini player, and the person picks one. First test: each role's words; none with no player.

## C · Android

- [x] **C1** `RemoteWire.kt`, `HttpServer.live`. First test: B2's captured event.
- [x] **C2** `RemoteLink` and the service's half. First test: B3's three.
- [x] **C3** `Controls`, the session's and the remote's, and `MainActivity` on it. First the session's alone, with no behaviour changed. First test: each named press makes the calls `MainActivity` makes today; on the remote each is one press,
  Clear included.
- [x] **C4** `takeHere()`, and the media session's play while remote. First test: B5's, and a play from a controller that is not ours takes over.
- [x] **C5** The strip, `playerRoom`, TalkBack, the settings switch. First test: the room with and without the strip; each role's words.

## D · Together

- [x] **D1** Both apps against a local server, the emulator and the iPhone simulator: S1 to S4, S8 to S10 of `docs/usability/038-remote-control.md`. A press from the background on each, with the parked page closed. Done 2026-12-17; what was not seen is in that file under Runs and goes to D4.
- [x] **D2** `docs/tech/decisions.md` (the held connection) and `design/decisions.md` (the strip, the taller mini player).
- [~] **D3** The server's deploy, then the Pixel and the Mac, each at the person's word. The Mac connected to the server in Settings first. Read right after: a held connection lives past five minutes and is back within seconds of its end.
  *Server deployed 2026-12-17 1:14 AM EST from dda256c4 (`railway up --service server`). Read live: `/remote/live`, `/remote/state` and `/remote/press` answer 401 with no token, where `/remote/live` was 404 before; health and the
  open radios 200. No installed app has it: at the person's word the Pixel and the Mac were left out. Not read, since it takes a fan's token: a held connection past five minutes through Railway. The switch's default is still off outside debug builds.*
- [ ] **D4** The live pass with the person: S1 to S11. The Pixel's battery over an hour of playing alone, with the switch on and off.
